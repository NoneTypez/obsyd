// Shared by the N02 sidecar tests (ADR 0038): the handlers, the recorded files and local servers that close
// after each test.
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach } from "vitest";
import { evmDataHandlers } from "./evm-data.ts";
import { evmFoundHandlers } from "./evm-found.ts";
import { RpcFailure } from "./rpc.ts";

export const WALLET = "0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826";
export const OTHER = "0x13978aee95f38490e9769C39B2773Ed763d9cd5F";
export const USDC = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
export const DAI = "0x6B175474E89094C44Da98b954EedeAC495271d0F";
const FIXTURES = new URL("../test/fixtures/evm-data/", import.meta.url);
export const fixture = (name: string) => readFileSync(new URL(name, FIXTURES), "utf8");

const handlers = { ...evmDataHandlers(), ...evmFoundHandlers() };
export const call = (method: string, params: unknown) => {
  const handler = handlers[method];
  if (!handler) throw new Error(`no handler ${method}`);
  return handler(params);
};

export async function failureCode(run: () => Promise<unknown>): Promise<number | undefined> {
  try {
    await run();
  } catch (error) {
    return error instanceof RpcFailure ? error.code : undefined;
  }
  return undefined;
}

const servers: Server[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) server.close();
});

export async function serve(
  answer: (request: IncomingMessage, body: string) => [number, string, Record<string, string>?],
) {
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
    });
    request.on("end", () => {
      const [status, text, headers] = answer(request, body);
      response.writeHead(status, { "content-type": "application/json", ...headers });
      response.end(text);
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
