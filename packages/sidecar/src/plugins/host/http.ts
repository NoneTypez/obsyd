// `ctx.http.fetch` on the host (PL02, ADR 0082). The plugin has no socket; the sidecar sends the request for it:
// through the tunnel of the target profile's proxy (P05 `tunnel.ts`) when it has one — a proxy that fails refuses
// the call with `proxy` and the request never goes directly — or straight to the site. TLS is always ours, checked
// against the system's certificates; redirects are not followed (a 3xx comes back as it is).

import { request as httpRequest, type IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { type TLSSocket, connect as tls } from "node:tls";
import type { HttpReply } from "@obsyd/plugin-sdk";
import { openTunnel, type ProxySpec, serverName } from "../../proxy/tunnel.ts";
import { type HttpCall, MAX_BODY_BYTES, readHttpCall } from "./http-request.ts";
import { Refused, refuse } from "./refusal.ts";

export interface HttpScope {
  /** The manifest's `hosts`. */
  readonly hosts: readonly string[];
  /** The target profile's proxy with its password (a class 2 secret, for this target only), or none. */
  readonly proxy: ProxySpec | null;
  /** Aborted when the run stops: the call fails with `stopped`. */
  readonly signal: AbortSignal;
  /** Test seam: a certificate to trust besides the system ones. */
  readonly ca?: string | undefined;
}

function secure(
  call: HttpCall,
  scope: HttpScope,
  track: (s: Duplex) => void,
  socket?: Duplex,
): Promise<TLSSocket> {
  return new Promise((resolve, reject) => {
    const options = { servername: serverName(call.host), ca: scope.ca };
    const wrapped = socket
      ? tls({ ...options, socket })
      : tls({ ...options, host: call.host, port: call.port });
    track(wrapped);
    wrapped.once("secureConnect", () => {
      wrapped.off("error", reject);
      resolve(wrapped);
    });
    wrapped.once("error", () => reject(new Refused("network")));
  });
}

async function connection(call: HttpCall, scope: HttpScope, track: (s: Duplex) => void) {
  if (scope.proxy === null) return secure(call, scope, track);
  let tunnel: Duplex;
  try {
    tunnel = await openTunnel(scope.proxy, call.host, call.port, { ca: scope.ca, track });
  } catch {
    return refuse("proxy");
  }
  return secure(call, scope, track, tunnel);
}

function readReply(response: IncomingMessage): Promise<HttpReply> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    response.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        response.destroy();
        reject(new Refused("invalid"));
      } else chunks.push(chunk);
    });
    response.on("end", () => {
      const headers: Record<string, string> = {};
      for (const [name, value] of Object.entries(response.headers)) {
        if (value !== undefined) headers[name] = Array.isArray(value) ? value.join(", ") : value;
      }
      resolve({
        status: response.statusCode ?? 0,
        headers,
        body: Buffer.concat(chunks).toString("utf8"),
      });
    });
    response.on("error", () => reject(new Refused("network")));
  });
}

function exchange(call: HttpCall, socket: TLSSocket): Promise<HttpReply> {
  return new Promise((resolve, reject) => {
    const body = call.body === null ? null : Buffer.from(call.body, "utf8");
    const outgoing = httpRequest({
      method: call.method,
      path: `${call.url.pathname}${call.url.search}`,
      setHost: false,
      headers: {
        ...call.headers,
        host: call.url.host,
        connection: "close",
        ...(body === null ? {} : { "content-length": String(body.length) }),
      },
      createConnection: () => socket,
    });
    outgoing.once("response", (response) => readReply(response).then(resolve, reject));
    outgoing.once("error", () => reject(new Refused("network")));
    outgoing.end(body ?? undefined);
  });
}

/** Sends one request for the plugin; resolves with the reply or rejects with a refusal. */
export async function httpFetch(raw: unknown, scope: HttpScope): Promise<HttpReply> {
  const call = readHttpCall(raw, scope.hosts);
  if (scope.signal.aborted) return refuse("stopped");
  const sockets: Duplex[] = [];
  const track = (socket: Duplex) => sockets.push(socket);
  let timer: NodeJS.Timeout | undefined;
  let onAbort: (() => void) | undefined;
  const cut = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Refused("network")), call.timeoutMs);
    onAbort = () => reject(new Refused("stopped"));
    scope.signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    const work = connection(call, scope, track).then((socket) => exchange(call, socket));
    return await Promise.race([work, cut]);
  } finally {
    clearTimeout(timer);
    if (onAbort) scope.signal.removeEventListener("abort", onAbort);
    for (const socket of sockets) socket.destroy();
  }
}
