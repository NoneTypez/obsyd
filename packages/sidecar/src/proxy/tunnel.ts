// A tunnel through a proxy of a profile (P05, ADR 0072), with Node's own sockets and no package: SOCKS5 (RFC 1928,
// login and password by RFC 1929; the host goes to the proxy by name, so the name is not looked up here), HTTP
// CONNECT with basic proxy authorization, and `https`: TLS to the proxy, then CONNECT inside it. The login and
// password are the ones the core gave for this check; they are written to the proxy and kept nowhere.
import { isIP, connect as tcp } from "node:net";
import type { Duplex } from "node:stream";
import { connect as tls } from "node:tls";
import { CheckFailed, Reader } from "./stream.ts";

export type Scheme = "socks5" | "http" | "https";

export interface ProxySpec {
  scheme: Scheme;
  host: string;
  port: number;
  login: string | null;
  password: string | null;
}

/** Test seams: a certificate to trust besides the system ones, and a list that gets every socket opened. */
export interface TunnelOptions {
  ca?: string | undefined;
  track: (socket: Duplex) => void;
}

const TLS_CODE =
  /^(ERR_TLS|ERR_SSL|CERT_|UNABLE_TO|DEPTH_ZERO|SELF_SIGNED|HOSTNAME_MISMATCH|ERR_OSSL)/;

/** A socket error as the reason of a failed check. */
export function reasonOf(error: unknown): CheckFailed {
  if (error instanceof CheckFailed) return error;
  const code = (error as { code?: unknown }).code;
  if (typeof code === "string" && TLS_CODE.test(code)) return new CheckFailed("tls");
  return new CheckFailed("refused");
}

/** `servername` for TLS: a name, never an IP address (RFC 6066). */
export const serverName = (host: string) => (isIP(host) ? undefined : host);

/** The open connection to the proxy itself (TLS for `https`). */
export function openProxy(proxy: ProxySpec, options: TunnelOptions): Promise<Duplex> {
  return new Promise((resolve, reject) => {
    const socket =
      proxy.scheme === "https"
        ? tls({
            host: proxy.host,
            port: proxy.port,
            servername: serverName(proxy.host),
            ca: options.ca,
          })
        : tcp({ host: proxy.host, port: proxy.port });
    options.track(socket);
    const ready = proxy.scheme === "https" ? "secureConnect" : "connect";
    socket.once(ready, () => {
      socket.off("error", reject);
      resolve(socket);
    });
    socket.once("error", (error) => reject(reasonOf(error)));
  });
}

/** The 16 bytes of an IPv6 address written with hex words (`::` stands for the zero words it leaves out). */
export function ipv6Bytes(host: string): number[] {
  const [head = "", tail = ""] = host.split("::");
  const words = (text: string) => (text === "" ? [] : text.split(":"));
  const left = words(head);
  const right = host.includes("::") ? words(tail) : [];
  const all = [...left, ...Array<string>(8 - left.length - right.length).fill("0"), ...right];
  return all.flatMap((word) => {
    const value = Number.parseInt(word, 16);
    return [value >> 8, value & 255];
  });
}

function socksAddress(host: string): Buffer {
  if (isIP(host) === 4) return Buffer.from([1, ...host.split(".").map(Number)]);
  if (isIP(host) === 6) return Buffer.from([4, ...ipv6Bytes(host)]);
  const name = Buffer.from(host, "utf8");
  return Buffer.concat([Buffer.from([3, name.length]), name]);
}

async function socksLogin(socket: Duplex, reader: Reader, proxy: ProxySpec) {
  const withLogin = proxy.login !== null;
  socket.write(Buffer.from(withLogin ? [5, 2, 0, 2] : [5, 1, 0]));
  const [version, method] = await reader.take(2);
  if (version !== 5) throw new CheckFailed("proxy");
  if (method === 0) return;
  if (method !== 2 || !withLogin) throw new CheckFailed("auth");
  const login = Buffer.from(proxy.login ?? "", "utf8");
  const password = Buffer.from(proxy.password ?? "", "utf8");
  socket.write(
    Buffer.concat([
      Buffer.from([1, login.length]),
      login,
      Buffer.from([password.length]),
      password,
    ]),
  );
  password.fill(0);
  const [, status] = await reader.take(2);
  if (status !== 0) throw new CheckFailed("auth");
}

async function socks5(
  socket: Duplex,
  reader: Reader,
  proxy: ProxySpec,
  host: string,
  port: number,
) {
  await socksLogin(socket, reader, proxy);
  const portBytes = Buffer.from([port >> 8, port & 255]);
  socket.write(Buffer.concat([Buffer.from([5, 1, 0]), socksAddress(host), portBytes]));
  const [version, reply, , kind] = await reader.take(4);
  if (version !== 5 || reply !== 0) throw new CheckFailed("proxy");
  const length = kind === 1 ? 4 : kind === 4 ? 16 : ((await reader.take(1))[0] ?? 0);
  await reader.take(length + 2);
}

async function httpConnect(
  socket: Duplex,
  reader: Reader,
  proxy: ProxySpec,
  host: string,
  port: number,
) {
  const authority = `${isIP(host) === 6 ? `[${host}]` : host}:${port}`;
  const lines = [`CONNECT ${authority} HTTP/1.1`, `Host: ${authority}`];
  if (proxy.login !== null) {
    const pair = Buffer.from(`${proxy.login}:${proxy.password ?? ""}`, "utf8");
    lines.push(`Proxy-Authorization: Basic ${pair.toString("base64")}`);
    pair.fill(0);
  }
  socket.write(`${lines.join("\r\n")}\r\n\r\n`);
  const head = await reader.until("\r\n\r\n");
  const status = Number(/^HTTP\/1\.[01] (\d{3})/.exec(head)?.[1]);
  if (status === 407) throw new CheckFailed("auth");
  if (!(status >= 200 && status < 300)) throw new CheckFailed("proxy");
}

/** A connection to `host:port` through the proxy, ready for the target's own protocol. */
export async function openTunnel(
  proxy: ProxySpec,
  host: string,
  port: number,
  options: TunnelOptions,
) {
  const socket = await openProxy(proxy, options);
  const reader = new Reader(socket);
  if (proxy.scheme === "socks5") await socks5(socket, reader, proxy, host, port);
  else await httpConnect(socket, reader, proxy, host, port);
  return reader.release();
}
