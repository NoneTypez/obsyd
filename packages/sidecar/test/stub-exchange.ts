// A stub exchange for the exchange tests (T00f, E01; ADR 0028, 0059). It serves the eight exchanges at once on
// their own paths: it tells the exchange by the header that carries the API key, checks the signature the way the
// exchange does (`stub-exchange/verify.ts`, node:crypto, independent of ccxt and the core) and answers from the
// recorded answers in `fixtures/exchanges`: a bad key or signature gets the exchange's "invalid key" answer, an
// account of scenario `noPermission` its "no permission" answer. The fictional accounts come from `STUB_ACCOUNTS`
// (JSON); the sidecar never sees them. Public requests (no key: the rules and price of a pair, E07) are answered
// from `fixtures/exchanges/public.json`; an order of the pair TIA gets the exchange's "insufficient balance"
// answer, so that a sale has a failed order. A withdrawal (E06) of exactly 666 gets the exchange's refusal, and
// `GET /__seen` lists the paths of the signed requests the stub answered, so a test can tell that the exchange
// never saw a request. OKX and KuCoin keep a funding account (E10, `stub-exchange/funding.ts`): a withdrawal over
// it is refused as «insufficient balance», a transfer from trading tops it up. It prints `listening <port>` when ready.
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import { fundingAnswer } from "./stub-exchange/funding.ts";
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
  orderRejected?: Answer;
  withdrawRoute?: string;
  withdrawRejected?: Answer;
}

/** The routes of the signed requests answered so far. */
const SEEN: string[] = [];
const REFUSED_AMOUNT = /(?:amount|amt)(?:=|":")666(?:&|"|$)/;

const PUBLIC = JSON.parse(
  readFileSync(new URL("./fixtures/exchanges/public.json", import.meta.url), "utf8"),
) as { answers: Record<string, unknown> };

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

/** The recorded public answer (about ARB), for the base asset the request names. */
function publicAnswer(incoming: Incoming, route: string): Answer {
  const params = incoming.url.searchParams;
  const asked = params.get("symbol") ?? params.get("instId") ?? params.get("currency_pair");
  const base = asked?.replace(/[-_]?USDT$/, "") ?? "ARB";
  const text = JSON.stringify(PUBLIC.answers[route]).replaceAll("ARB", base);
  return { status: 200, body: JSON.parse(text) as unknown };
}

function answer(incoming: Incoming): Answer {
  const target = exchangeOf(incoming);
  const route = `${incoming.method} ${incoming.url.pathname}`;
  if (target === undefined && route === "GET /__seen") return { status: 200, body: SEEN };
  if (target === undefined && route in PUBLIC.answers) return publicAnswer(incoming, route);
  if (target === undefined) return { status: 401, body: { error: "no API key" } };
  const recorded = fixture(target.id);
  const account = signer(incoming, ACCOUNTS);
  if (account === undefined) return recorded.invalidKey;
  SEEN.push(route);
  const denied = recorded.noPermission[route];
  const withdrawal = route === recorded.withdrawRoute;
  const refused = REFUSED_AMOUNT.test(incoming.body + incoming.url.search);
  if (withdrawal && refused && recorded.withdrawRejected !== undefined) {
    return recorded.withdrawRejected;
  }
  const funding = fundingAnswer(target.id, incoming, recorded);
  if (funding !== undefined) return funding;
  const order =
    !withdrawal &&
    incoming.method === "POST" &&
    (incoming.body + incoming.url.search).includes("TIA");
  if (order && recorded.orderRejected !== undefined) return recorded.orderRejected;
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
