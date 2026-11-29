// The gate of a profile's browser (PL03, ADR 0093): a proxy on the loopback that the browser is told to use, and the
// only way the browser reaches the network. It takes `CONNECT host:443` and nothing else (pages are https), and
// carries it through the target profile's proxy with P05's `openTunnel` — SOCKS5 with a login, HTTP or https proxies,
// the password given for this target and written only to the proxy — or straight when the profile has none. The
// browser never gets the proxy's password; a proxy that does not answer fails the connection, which is counted, and
// the connection never goes around it.
import { type AddressInfo, createServer, type Socket, connect as tcp } from "node:net";
import type { Duplex } from "node:stream";
import { openTunnel, type ProxySpec } from "../../proxy/tunnel.ts";

const MAX_HEAD = 8 * 1024;
const HTTPS_PORT = 443;
const CONNECT = /^CONNECT (\S+) HTTP\/1\.[01]$/;
const AUTHORITY = /^([A-Za-z0-9.-]+|\[[0-9A-Fa-f:.]+\]):(\d{1,5})$/;

export interface Gate {
  readonly port: number;
  /** How many connections the profile's proxy failed. */
  readonly proxyFailures: number;
  address(): AddressInfo | string | null;
  close(): Promise<void>;
}

/** Test seam: a certificate an https proxy may present besides the system ones. */
export interface GateOptions {
  readonly ca?: string | undefined;
}

type Target = { host: string; port: number } | { refusal: string };

function targetOf(head: string): Target {
  const line = head.split("\r\n", 1)[0] ?? "";
  const request = CONNECT.exec(line);
  if (request === null) return { refusal: "405 Method Not Allowed" };
  const authority = AUTHORITY.exec(request[1] ?? "");
  if (authority === null) return { refusal: "400 Bad Request" };
  const port = Number(authority[2]);
  if (port !== HTTPS_PORT) return { refusal: "403 Forbidden" };
  return { host: (authority[1] ?? "").replace(/^\[|\]$/g, ""), port };
}

function direct(host: string, port: number, track: (socket: Duplex) => void): Promise<Duplex> {
  return new Promise((resolve, reject) => {
    const socket = tcp({ host, port });
    track(socket);
    socket.once("connect", () => {
      socket.off("error", reject);
      resolve(socket);
    });
    socket.once("error", reject);
  });
}

class ProfileGate implements Gate {
  readonly #server = createServer((client) => this.#accept(client));
  readonly #sockets = new Set<Duplex>();
  readonly #proxy: ProxySpec | null;
  readonly #options: GateOptions;
  #failures = 0;

  constructor(proxy: ProxySpec | null, options: GateOptions) {
    this.#proxy = proxy;
    this.#options = options;
  }

  get port(): number {
    return (this.#server.address() as AddressInfo).port;
  }

  get proxyFailures(): number {
    return this.#failures;
  }

  address(): AddressInfo | string | null {
    return this.#server.address();
  }

  listen(): Promise<void> {
    return new Promise((resolve) => this.#server.listen(0, "127.0.0.1", resolve));
  }

  close(): Promise<void> {
    for (const socket of this.#sockets) socket.destroy();
    this.#sockets.clear();
    return new Promise((resolve) => this.#server.close(() => resolve()));
  }

  #track = (socket: Duplex): void => {
    this.#sockets.add(socket);
    socket.once("close", () => this.#sockets.delete(socket));
    socket.on("error", () => socket.destroy());
  };

  #accept(client: Socket): void {
    this.#track(client);
    let head = Buffer.alloc(0);
    const read = (chunk: Buffer) => {
      head = Buffer.concat([head, chunk]);
      const end = head.indexOf("\r\n\r\n");
      if (end < 0 && head.length <= MAX_HEAD) return;
      client.off("data", read);
      if (end < 0) return this.#refuse(client, "431 Request Header Fields Too Large");
      const target = targetOf(head.subarray(0, end).toString("latin1"));
      if ("refusal" in target) return this.#refuse(client, target.refusal);
      void this.#carry(client, target.host, target.port, head.subarray(end + 4));
    };
    client.on("data", read);
  }

  #refuse(client: Socket, status: string): void {
    client.end(`HTTP/1.1 ${status}\r\nContent-Length: 0\r\n\r\n`);
  }

  async #carry(client: Socket, host: string, port: number, early: Buffer): Promise<void> {
    let upstream: Duplex;
    try {
      const options = { ca: this.#options.ca, track: this.#track };
      upstream = this.#proxy
        ? await openTunnel(this.#proxy, host, port, options)
        : await direct(host, port, this.#track);
    } catch {
      if (this.#proxy !== null) this.#failures += 1;
      this.#refuse(client, "502 Bad Gateway");
      return;
    }
    this.#track(upstream);
    client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
    if (early.length > 0) upstream.write(early);
    client.pipe(upstream).pipe(client);
    client.once("close", () => upstream.destroy());
    upstream.once("close", () => client.destroy());
  }
}

/** A gate for one profile's browser, listening on a free port of the loopback. */
export async function openGate(proxy: ProxySpec | null, options: GateOptions = {}): Promise<Gate> {
  const gate = new ProfileGate(proxy, options);
  await gate.listen();
  return gate;
}
