// Test helpers of the plugin host (PL02): an https site that answers for `api.example.org` with the test certificate,
// a SOCKS5 proxy that carries every connection to that site (so the plugin's fixed host reaches the loopback), an
// installed fixture, the spec of one target and a stand-in core that records what it was asked.
import { mkdtempSync, readFileSync, realpathSync } from "node:fs";
import { createServer as createHttps, type Server as HttpsServer } from "node:https";
import { type AddressInfo, connect, createServer, type Server, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach } from "vitest";
import type { CoreRequest } from "../../core.ts";
import { installPackage } from "../install.ts";
import type { TargetSpec } from "./spec.ts";

const TLS = new URL("../../../test/fixtures/plugins-tls/", import.meta.url);
export const SITE_CERT = readFileSync(new URL("api.example.org.cert.pem", TLS), "utf8");
const SITE_KEY = readFileSync(new URL("api.example.org.key.pem", TLS), "utf8");
export const FIXTURES = fileURLToPath(new URL("../../../test/fixtures/plugins/", import.meta.url));

const servers: (Server | HttpsServer)[] = [];
const sockets: Socket[] = [];
afterEach(() => {
  for (const socket of sockets.splice(0)) socket.destroy();
  for (const server of servers.splice(0)) server.close();
});

async function listen(server: Server | HttpsServer): Promise<number> {
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return (server.address() as AddressInfo).port;
}

/**
 * `api.example.org` on the loopback: every request gets 200 and `body`. Returns its port, the paths asked and the
 * `Authorization` of each request (none: `undefined`).
 */
export async function site(
  body: string,
): Promise<{ port: number; paths: string[]; auth: (string | undefined)[] }> {
  const paths: string[] = [];
  const auth: (string | undefined)[] = [];
  const server = createHttps({ key: SITE_KEY, cert: SITE_CERT }, (request, response) => {
    paths.push(request.url ?? "");
    auth.push(request.headers.authorization);
    response.writeHead(200, { "content-type": "application/json" });
    response.end(body);
  });
  return { port: await listen(server), paths, auth };
}

/** A SOCKS5 proxy without a login that carries any host to `127.0.0.1:port`; returns its port. */
export function forwarder(port: number): Promise<number> {
  const server = createServer((client) => {
    sockets.push(client);
    // A browser behind it drops connections at will (PL03): a reset ends the pair quietly.
    client.on("error", () => client.destroy());
    let stage = 0;
    client.on("data", (chunk: Buffer) => {
      if (stage === 0) client.write(Buffer.from([5, 0]));
      if (stage === 1) {
        const upstream = connect(port, "127.0.0.1", () => {
          client.write(Buffer.from([5, 0, 0, 1, 127, 0, 0, 1, 0, 0]));
          client.pipe(upstream).pipe(client);
        });
        upstream.on("error", () => client.destroy());
        sockets.push(upstream);
      }
      if (stage <= 1) stage += 1;
      else if (chunk.length === 0) client.end();
    });
  });
  return listen(server);
}

/** Installs a fixture into a new root; returns the root, the id and the hash. */
export async function installed(fixture: string) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "obsyd-host-")));
  const result = await installPackage({ source: join(FIXTURES, fixture), root });
  if (!result.ok) throw new Error(`the fixture ${fixture} does not install`);
  return { root, key: result.manifest.id, hash: result.hash };
}

export const RUN = "00000000-0000-4000-8000-000000000001";
export const ITEM = "00000000-0000-4000-8000-000000000002";
export const WALLET_ID = "00000000-0000-4000-8000-000000000003";

export function specOf(
  place: { root: string; key: string; hash: string },
  overrides: Partial<TargetSpec> = {},
): TargetSpec {
  return {
    runId: RUN,
    itemId: ITEM,
    ...place,
    mode: "live",
    deadlineMs: Date.now() + 60_000,
    target: { kind: "wallet", profile: null, wallets: [{ network: "evm", address: "0x00a1" }] },
    accounts: [],
    wallet: null,
    proxy: null,
    rpc: {},
    browser: null,
    ...overrides,
  };
}

export interface Asked {
  readonly method: string;
  readonly params: Record<string, unknown>;
}

/** A core that records every request and answers with `answer` (null by default). */
export function recordingCore(answer: (asked: Asked) => unknown = () => null) {
  const asked: Asked[] = [];
  const core: CoreRequest = async (method, params) => {
    const call = { method, params: params as Record<string, unknown> };
    asked.push(call);
    return answer(call);
  };
  return { core, asked };
}
