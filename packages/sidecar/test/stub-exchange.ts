// A stub exchange for the exchange tests (T00f, E01; ADR 0028, 0059). It serves the eight exchanges at once on
// their own paths: it tells the exchange by the header that carries the API key, checks the signature the way the
// exchange does (`stub-exchange/verify.ts`, node:crypto, independent of ccxt and the core) and answers from the
// recorded answers in `fixtures/exchanges`: a bad key or signature gets the exchange's "invalid key" answer, an
// account of scenario `noPermission` its "no permission" answer. The fictional accounts come from `STUB_ACCOUNTS`
// (JSON); the sidecar never sees them. It prints `listening <port>` when ready.
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import {
  type ExchangeId,
  exchangeOf,
  type Incoming,
  type StubAccount,
  signer,
} from "./stub-exchange/verify.ts";

interface Answer {
  status: number;
  body: unknown;
}

interface Fixture {
  answers: Record<string, unknown>;
  invalidKey: Answer;
  noPermission: Record<string, Answer>;
}

const ACCOUNTS = JSON.parse(process.env.STUB_ACCOUNTS ?? "[]") as StubAccount[];

function fixture(id: ExchangeId): Fixture {
  const url = new URL(`./fixtures/exchanges/${id}.json`, import.meta.url);
  return JSON.parse(readFileSync(url, "utf8")) as Fixture;
}

function headers(request: IncomingMessage): Record<string, string> {
  const flat: Record<string, string> = {};
  for (const [name, value] of Object.entries(request.headers)) flat[name] = String(value ?? "");
  return flat;
}

function answer(incoming: Incoming): Answer {
  const target = exchangeOf(incoming);
  if (target === undefined) return { status: 401, body: { error: "no API key" } };
  const recorded = fixture(target.id);
  const account = signer(incoming, ACCOUNTS);
  if (account === undefined) return recorded.invalidKey;
  const route = `${incoming.method} ${incoming.url.pathname}`;
  const denied = recorded.noPermission[route];
  if (account.scenario === "noPermission" && denied !== undefined) return denied;
  if (!(route in recorded.answers)) return { status: 404, body: { error: "no such path" } };
  return { status: 200, body: recorded.answers[route] };
}

const server = createServer((request, response) => {
  let body = "";
  request.on("data", (chunk: Buffer) => {
    body += chunk.toString("utf8");
  });
  request.on("end", () => {
    const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "stub.test"}`);
    const { status, body: reply } = answer({
      method: request.method ?? "GET",
      url,
      headers: headers(request),
      body,
    });
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(reply));
  });
});

server.listen(0, "127.0.0.1", () => {
  const address = server.address();
  const port = typeof address === "object" && address !== null ? address.port : 0;
  process.stdout.write(`listening ${port}\n`);
});
process.stdin.resume();
process.stdin.on("end", () => process.exit(0));
