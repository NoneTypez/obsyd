// The gate of a profile's browser (PL03, ADR 0093): the browser reaches the network only through it, and it carries
// only `CONNECT host:443` through the profile's proxy (or straight when the profile has none). A proxy that does not
// answer fails the connection and is counted; nothing goes around it.
import { type AddressInfo, connect, type Socket } from "node:net";
import { connect as tls } from "node:tls";
import { afterEach, describe, expect, it } from "vitest";
import { forwarder, SITE_CERT, site } from "../host/host.testing.ts";
import { type Gate, openGate } from "./gate.ts";

const gates: Gate[] = [];
afterEach(async () => {
  for (const gate of gates.splice(0)) await gate.close();
});

const socksAt = (port: number) =>
  ({ scheme: "socks5", host: "127.0.0.1", port, login: null, password: null }) as const;

async function gateTo(proxy: ReturnType<typeof socksAt> | null): Promise<Gate> {
  const gate = await openGate(proxy, { ca: SITE_CERT });
  gates.push(gate);
  return gate;
}

/** Sends `head` to the gate and resolves with the socket and the first line it answers. */
function ask(gate: Gate, head: string): Promise<{ socket: Socket; status: string }> {
  return new Promise((resolve, reject) => {
    const socket = connect(gate.port, "127.0.0.1", () => socket.write(head));
    socket.once("data", (chunk: Buffer) => {
      resolve({ socket, status: chunk.toString("latin1").split("\r\n")[0] ?? "" });
    });
    socket.once("error", reject);
  });
}

describe("openGate", () => {
  it("listens on the loopback only", async () => {
    const gate = await gateTo(null);
    expect(gate.port).toBeGreaterThan(0);
    expect((gate.address() as AddressInfo).address).toBe("127.0.0.1");
  });

  it("carries a CONNECT to port 443 through the profile's proxy", async () => {
    const page = await site("hello");
    const proxy = await forwarder(page.port);
    const gate = await gateTo(socksAt(proxy));
    const { socket, status } = await ask(gate, "CONNECT api.example.org:443 HTTP/1.1\r\n\r\n");
    expect(status).toBe("HTTP/1.1 200 Connection Established");
    const secure = tls({ socket, servername: "api.example.org", ca: SITE_CERT });
    secure.write("GET /through HTTP/1.1\r\nHost: api.example.org\r\nConnection: close\r\n\r\n");
    const reply = await new Promise<string>((resolve) => {
      let text = "";
      secure.on("data", (chunk: Buffer) => {
        text += chunk.toString("utf8");
      });
      secure.on("end", () => resolve(text));
    });
    expect(reply).toContain("hello");
    expect(page.paths).toEqual(["/through"]);
  });

  it.each([
    [
      "a plain request",
      "GET http://api.example.org/ HTTP/1.1\r\nHost: api.example.org\r\n\r\n",
      "405",
    ],
    ["another port", "CONNECT api.example.org:80 HTTP/1.1\r\n\r\n", "403"],
    ["no port", "CONNECT api.example.org HTTP/1.1\r\n\r\n", "400"],
  ])("refuses %s and opens nothing", async (_, head, code) => {
    const page = await site("hello");
    const proxy = await forwarder(page.port);
    const gate = await gateTo(socksAt(proxy));
    const { status } = await ask(gate, head);
    expect(status.split(" ")[1]).toBe(code);
    expect(page.paths).toEqual([]);
  });

  it("fails a connection when the proxy does not answer, counts it and never goes straight", async () => {
    const gate = await gateTo(socksAt(9));
    expect(gate.proxyFailures).toBe(0);
    const { status } = await ask(gate, "CONNECT api.example.org:443 HTTP/1.1\r\n\r\n");
    expect(status).toBe("HTTP/1.1 502 Bad Gateway");
    expect(gate.proxyFailures).toBe(1);
  });

  it("closes the connections it carries when it is closed", async () => {
    const page = await site("hello");
    const proxy = await forwarder(page.port);
    const gate = await gateTo(socksAt(proxy));
    const { socket } = await ask(gate, "CONNECT api.example.org:443 HTTP/1.1\r\n\r\n");
    const closed = new Promise<void>((resolve) => socket.once("close", () => resolve()));
    await gate.close();
    await closed;
    expect(socket.destroyed).toBe(true);
  });
});
