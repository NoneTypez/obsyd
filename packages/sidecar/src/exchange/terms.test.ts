// The withdrawal terms and the withdrawal lookup of B01 (ADR 0067) on the seven exchanges with withdrawals: real
// ccxt calls, answered from the recorded answers by method and path. The signed calls go through the delegation
// (here a stand-in core); the public ones (KuCoin, Gate) must not: the core signs no public path.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ErrorCode, RpcFailure } from "../rpc.ts";
import { createExchange, type ExchangeId } from "./create.ts";
import { delegateSigning } from "./delegate.ts";
import { findWithdrawal, type WithdrawalLookup } from "./history.ts";
import { caller } from "./read.ts";
import { readWithdrawTerms } from "./terms.ts";

const WITHDRAWING = ["binance", "bybit", "okx", "kucoin", "gate", "mexc", "bingx"] as const;

interface Fixture {
  answers: Record<string, unknown>;
  expected: {
    withdrawTerms: { coin: string; network: string; terms: unknown };
    lookup: { query: WithdrawalLookup; found: unknown; otherId: string };
  };
}

const read = (path: string) =>
  JSON.parse(
    readFileSync(new URL(`../../test/fixtures/exchanges/${path}`, import.meta.url), "utf8"),
  );
const PUBLIC = read("public.json") as { answers: Record<string, unknown> };

function answerOf(answers: Record<string, unknown>, url: string, method: string, asked: string[]) {
  const route = `${method} ${new URL(url).pathname}`;
  asked.push(route);
  if (!(route in answers)) throw new Error(`no answer for ${route}`);
  return answers[route];
}

/** The signed calls (through a stand-in core) and the public calls of `id`, and the routes each asked. */
function calls(id: ExchangeId) {
  const fixture = read(`${id}.json`) as Fixture;
  const signed = createExchange(id, "http://stub.test");
  const asked = { signed: [] as string[], open: [] as string[] };
  delegateSigning(signed, {
    exchange: id,
    account: "a",
    sign: async ({ request }) => {
      const fill = (text: string) => text.replaceAll(/OBSYD_[A-Z_]+/g, "x");
      const headers = Object.entries(request.headers).map(([name, value]) => [name, fill(value)]);
      return { url: fill(request.url), headers: Object.fromEntries(headers), body: request.body };
    },
    send: async (url, method) => answerOf(fixture.answers, url, method, asked.signed),
  });
  const open = createExchange(id, "http://stub.test");
  open.fetch = async (url: string, method = "GET") =>
    answerOf(PUBLIC.answers, url, method, asked.open);
  return { fixture, signed, calls: { call: caller(signed), open: caller(open) }, asked };
}

describe("the terms of a withdrawal", () => {
  it.each(WITHDRAWING)("%s: fee, minimum, step and whether it pays out, exact", async (id) => {
    const { fixture, signed, calls: both, asked } = calls(id);
    const { coin, network, terms } = fixture.expected.withdrawTerms;
    expect(await readWithdrawTerms(id, signed, both, coin, network)).toEqual(terms);
    const publicRead = id === "kucoin" || id === "gate";
    expect(asked.open.length > 0).toBe(publicRead);
  });

  it.each(WITHDRAWING)("%s: a network the exchange does not list has no terms", async (id) => {
    const { signed, calls: both } = calls(id);
    expect(await readWithdrawTerms(id, signed, both, "ETH", "TON")).toBeNull();
  });

  it("HTX has no withdrawals", async () => {
    const htx = createExchange("htx", "http://stub.test");
    const none = { call: caller(htx), open: caller(htx) };
    await expect(readWithdrawTerms("htx", htx, none, "ETH", "ARBONE")).rejects.toEqual(
      new RpcFailure(ErrorCode.OperationNotAllowed),
    );
  });
});

describe("a withdrawal in the history", () => {
  it.each(WITHDRAWING)(
    "%s: found after a timeout by the request id or the address and amount",
    async (id) => {
      const { fixture, calls: both } = calls(id);
      const { query, found } = fixture.expected.lookup;
      expect(await findWithdrawal(id, both.call, query)).toEqual(found);
    },
  );

  it.each(WITHDRAWING)("%s: found by the exchange's id with its own status", async (id) => {
    const { fixture, calls: both } = calls(id);
    const { query, otherId } = fixture.expected.lookup;
    const other = await findWithdrawal(id, both.call, { ...query, id: otherId });
    expect(other).toEqual({ found: true, id: otherId, status: "pending" });
  });

  it.each(WITHDRAWING)("%s: another amount to the address is not this withdrawal", async (id) => {
    const { fixture, calls: both } = calls(id);
    const query = { ...fixture.expected.lookup.query, clientId: "wnotsent01", amount: "0.26" };
    expect(await findWithdrawal(id, both.call, query)).toEqual({ found: false });
  });
});
