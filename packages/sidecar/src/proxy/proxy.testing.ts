// Local proxies and targets for the tests of the proxy check (P05, ADR 0072): a SOCKS5 proxy (RFC 1928, login and
// password by RFC 1929), an HTTP proxy that answers CONNECT (over TLS too), a plain or TLS target that answers 204,
// and a server that accepts and never answers. Each one remembers what it was told; all close after each test.
import { readFileSync } from "node:fs";
import { createServer as createHttp, type Server as HttpServer } from "node:http";
import { createServer as createHttps } from "node:https";
import { type AddressInfo, connect, createServer, type Server, type Socket } from "node:net";
import { createServer as createTls } from "node:tls";
import { afterEach } from "vitest";

const FIXTURES = new URL("../../test/fixtures/proxy/", import.meta.url);
export const TEST_CERT = readFileSync(new URL("localhost.cert.pem", FIXTURES), "utf8");
export const TEST_KEY = readFileSync(new URL("localhost.key.pem", FIXTURES), "utf8");

type Closable = Server | HttpServer;
const servers: Closable[] = [];
const sockets: Socket[] = [];
afterEach(() => {
  for (const socket of sockets.splice(0)) socket.destroy();
  for (const server of servers.splice(0)) server.close();
});

async function listen(server: Closable): Promise<number> {
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return (server.address() as AddressInfo).port;
}

/** A target that answers every request with 204 (`tls`: over TLS with the test certificate). */
export function target(tls = false): Promise<number> {
  const answer = (_: unknown, response: import("node:http").ServerResponse) => {
    response.writeHead(204);
    response.end();
  };
  const server = tls ? createHttps({ key: TEST_KEY, cert: TEST_CERT }, answer) : createHttp(answer);
  return listen(server);
}

/** Accepts a connection and says nothing. */
export function silent(): Promise<number> {
  return listen(
    createServer((socket) => {
      sockets.push(socket);
    }),
  );
}

/** A port nothing listens on. */
export async function closedPort(): Promise<number> {
  const server = createServer();
  const port = await listen(server);
  server.close();
  return port;
}

export interface Credentials {
  login: string;
  password: string;
}

/** What a test proxy was told: the credentials it got and the host it was asked to reach. */
export interface Seen {
  credentials: Credentials[];
  hosts: string[];
}

function pipeTo(client: Socket, host: string, port: number, ready: () => void) {
  const upstream = connect({ host: host === "localhost" ? "127.0.0.1" : host, port }, ready);
  sockets.push(upstream);
  upstream.on("error", () => client.destroy());
  client.on("error", () => upstream.destroy());
  client.pipe(upstream).pipe(client);
}

/** Reads a SOCKS5 exchange from `socket` in steps; each step waits for its bytes. */
function bytesOf(socket: Socket) {
  let buffer = Buffer.alloc(0);
  let wake: (() => void) | null = null;
  const onData = (chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk]);
    wake?.();
  };
  socket.on("data", onData);
  const take = async (n: number) => {
    while (buffer.length < n) await new Promise<void>((resolve) => (wake = resolve));
    const out = buffer.subarray(0, n);
    buffer = buffer.subarray(n);
    return out;
  };
  return { take, stop: () => socket.off("data", onData) };
}

async function socksAuth(
  socket: Socket,
  read: ReturnType<typeof bytesOf>,
  want: Credentials | null,
  seen: Seen,
) {
  const [, count] = await read.take(2);
  const methods = [...(await read.take(count ?? 0))];
  const method = want ? 2 : 0;
  if (!methods.includes(method)) {
    socket.end(Buffer.from([5, 0xff]));
    return false;
  }
  socket.write(Buffer.from([5, method]));
  if (!want) return true;
  const [, loginLength] = await read.take(2);
  const login = (await read.take(loginLength ?? 0)).toString();
  const [passwordLength] = await read.take(1);
  const password = (await read.take(passwordLength ?? 0)).toString();
  seen.credentials.push({ login, password });
  const good = login === want.login && password === want.password;
  socket.write(Buffer.from([1, good ? 0 : 1]));
  if (!good) socket.end();
  return good;
}

async function socksHost(read: ReturnType<typeof bytesOf>): Promise<string> {
  const [, , , kind] = await read.take(4);
  if (kind === 1) return [...(await read.take(4))].join(".");
  if (kind === 3) {
    const [length] = await read.take(1);
    return (await read.take(length ?? 0)).toString();
  }
  return (await read.take(16)).toString("hex");
}

/** A SOCKS5 proxy; `want` null takes anyone without a login. */
export async function socks5(want: Credentials | null) {
  const seen: Seen = { credentials: [], hosts: [] };
  const server = createServer(async (socket) => {
    sockets.push(socket);
    socket.on("error", () => undefined);
    const read = bytesOf(socket);
    if (!(await socksAuth(socket, read, want, seen))) return;
    const host = await socksHost(read);
    const port = (await read.take(2)).readUInt16BE(0);
    read.stop();
    seen.hosts.push(host);
    pipeTo(socket, host, port, () => socket.write(Buffer.from([5, 0, 0, 1, 127, 0, 0, 1, 0, 0])));
  });
  return { port: await listen(server), seen };
}

/** An HTTP proxy that answers CONNECT; `tls` puts it behind the test certificate (an `https` proxy). */
export async function httpConnect(want: Credentials | null, tls = false) {
  const seen: Seen = { credentials: [], hosts: [] };
  const onSocket = (socket: Socket) => {
    sockets.push(socket);
    socket.on("error", () => undefined);
    let head = "";
    const onData = (chunk: Buffer) => {
      head += chunk.toString("latin1");
      if (!head.includes("\r\n\r\n")) return;
      socket.off("data", onData);
      const [requestLine = "", ...headers] = head.split("\r\n");
      const [, authority = ""] = requestLine.split(" ");
      const auth = headers.find((h) => h.toLowerCase().startsWith("proxy-authorization:"));
      const pair = auth ? Buffer.from(auth.split(" ").pop() ?? "", "base64").toString() : "";
      const split = pair.indexOf(":");
      if (auth)
        seen.credentials.push({ login: pair.slice(0, split), password: pair.slice(split + 1) });
      const good = !want || pair === `${want.login}:${want.password}`;
      if (!good) {
        socket.end("HTTP/1.1 407 Proxy Authentication Required\r\nContent-Length: 0\r\n\r\n");
        return;
      }
      const cut = authority.lastIndexOf(":");
      const host = authority.slice(0, cut).replace(/^\[|\]$/g, "");
      seen.hosts.push(host);
      pipeTo(socket, host, Number(authority.slice(cut + 1)), () =>
        socket.write("HTTP/1.1 200 Connection established\r\n\r\n"),
      );
    };
    socket.on("data", onData);
  };
  const server = tls
    ? createTls({ key: TEST_KEY, cert: TEST_CERT }, onSocket)
    : createServer(onSocket);
  return { port: await listen(server), seen };
}
