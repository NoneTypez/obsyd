// `proxy.check` (P05, ADR 0072): whether a proxy of a profile carries a request, and how fast. The core sends the
// proxy with its login and password for this one check (a class 2 secret, ADR 0011), and the target it chose; the
// sidecar opens a tunnel, speaks TLS to an `https` target inside it, sends `GET /` and waits for the status line of
// any answer. `replyMs` runs from the first connection to that line. Every failure is `ok: false` with a reason;
// the password is never in an answer, an error or a log line, and nothing keeps it after the check.
import type { Duplex } from "node:stream";
import { connect as tls } from "node:tls";
import { ErrorCode, type Handler, RpcFailure } from "../rpc.ts";
import { CheckFailed, type FailReason, Reader } from "./stream.ts";
import { openTunnel, type ProxySpec, reasonOf, type Scheme, serverName } from "./tunnel.ts";

export interface CheckSpec extends ProxySpec {
  target: string;
  timeoutMs: number;
}

export type CheckResult = { ok: true; replyMs: number } | { ok: false; reason: FailReason };

const SCHEMES: readonly Scheme[] = ["socks5", "http", "https"];
const MAX_TIMEOUT_MS = 60_000;
/** Login and password are one byte of length each in SOCKS5 (RFC 1929). */
const MAX_CREDENTIAL = 255;

const invalid = () => new RpcFailure(ErrorCode.InvalidParams);

function credential(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== "string" || Buffer.byteLength(value, "utf8") > MAX_CREDENTIAL)
    throw invalid();
  return value;
}

/** The params of `proxy.check`; anything else is `InvalidParams` (whose message never repeats a value). */
export function readSpec(params: unknown): CheckSpec {
  if (typeof params !== "object" || params === null) throw invalid();
  const p = params as Record<string, unknown>;
  const scheme = SCHEMES.find((s) => s === p.scheme);
  const port = p.port;
  const portOk = typeof port === "number" && Number.isInteger(port) && port >= 1 && port <= 65535;
  const timeout = p.timeoutMs;
  const timeoutOk = typeof timeout === "number" && Number.isInteger(timeout) && timeout >= 1;
  if (!scheme || typeof p.host !== "string" || p.host === "" || !portOk || !timeoutOk)
    throw invalid();
  if (typeof p.target !== "string" || !/^https?:\/\/[^/]/.test(p.target)) throw invalid();
  const login = credential(p.login);
  const password = credential(p.password);
  if (password !== null && login === null) throw invalid();
  const timeoutMs = Math.min(timeout as number, MAX_TIMEOUT_MS);
  return {
    scheme,
    host: p.host,
    port: port as number,
    login,
    password,
    target: p.target,
    timeoutMs,
  };
}

/** Test seam: a certificate to trust besides the system ones (the local test servers). */
export interface CheckOptions {
  ca?: string;
}

function secure(socket: Duplex, host: string, ca: string | undefined, track: (s: Duplex) => void) {
  return new Promise<Duplex>((resolve, reject) => {
    const wrapped = tls({ socket, servername: serverName(host), ca });
    track(wrapped);
    wrapped.once("secureConnect", () => {
      wrapped.off("error", reject);
      resolve(wrapped);
    });
    wrapped.once("error", (error) => reject(reasonOf(error)));
  });
}

async function statusLine(spec: CheckSpec, options: CheckOptions, track: (s: Duplex) => void) {
  const url = new URL(spec.target);
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const https = url.protocol === "https:";
  const port = url.port === "" ? (https ? 443 : 80) : Number(url.port);
  const tunnel = await openTunnel(spec, host, port, { ca: options.ca, track });
  const socket = https ? await secure(tunnel, host, options.ca, track) : tunnel;
  if (!https) socket.resume();
  const reader = new Reader(socket);
  socket.write(
    `GET / HTTP/1.1\r\nHost: ${url.host}\r\nUser-Agent: obsyd\r\nConnection: close\r\n\r\n`,
  );
  const line = await reader.until("\r\n");
  if (!/^HTTP\/1\.[01] \d{3}/.test(line)) throw new CheckFailed("proxy");
}

/** Runs one check; resolves with the result, never rejects. */
export async function checkProxy(
  spec: CheckSpec,
  options: CheckOptions = {},
): Promise<CheckResult> {
  const sockets: Duplex[] = [];
  const track = (socket: Duplex) => sockets.push(socket);
  const started = performance.now();
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new CheckFailed("timeout")), spec.timeoutMs);
  });
  try {
    await Promise.race([statusLine(spec, options, track), deadline]);
    return { ok: true, replyMs: Math.max(1, Math.round(performance.now() - started)) };
  } catch (error) {
    return { ok: false, reason: reasonOf(error).reason };
  } finally {
    clearTimeout(timer);
    for (const socket of sockets) socket.destroy();
  }
}

export function proxyHandlers(): Record<string, Handler> {
  return { "proxy.check": (params) => checkProxy(readSpec(params)) };
}
