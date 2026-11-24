// The funding account of OKX and KuCoin (E10, ADR 0068): its balance and a transfer from the trading account to it,
// as real ccxt writes them; the core's signature is a stand-in, the answers come from the recorded answers.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ErrorCode, RpcFailure } from "../rpc.ts";
import { createExchange, type ExchangeId } from "./create.ts";
import { delegateSigning, type SignCall } from "./delegate.ts";
import {
  hasFunding,
  parseTransfer,
  readFunding,
  readTransfer,
  submitTransfer,
  type TransferInput,
  transferCall,
} from "./funding.ts";
import { caller } from "./read.ts";

const FUNDING_EXCHANGES = ["okx", "kucoin"] as const;

interface Fixture {
  answers: Record<string, unknown>;
  transferRoute: string;
  transferRejected: { status: number; body: unknown };
  expected: { funding: unknown; transfer: { id: string } };
}

const load = (name: string): Fixture =>
  JSON.parse(
    readFileSync(new URL(`../../test/fixtures/exchanges/${name}.json`, import.meta.url), "utf8"),
  ) as Fixture;

const ETH: TransferInput = { coin: "ETH", amount: "0.2502", clientId: "t0000000000000001" };

/** Answers by `METHOD /path` and, first, by `METHOD /path?query` (KuCoin reads both accounts on one path). */
function connected(id: ExchangeId, answers: Record<string, unknown>, run?: string) {
  const calls: SignCall[] = [];
  const exchange = createExchange(id, "http://stub.test");
  delegateSigning(exchange, {
    exchange: id,
    account: "a",
    ...(run === undefined ? {} : { run }),
    sign: async (call) => {
      calls.push(call);
      const fill = (text: string) => text.replaceAll(/OBSYD_[A-Z_]+/g, "x");
      const headers = Object.fromEntries(
        Object.entries(call.request.headers).map(([name, value]) => [name, fill(value)]),
      );
      const body = call.request.body === null ? null : fill(call.request.body);
      return { url: fill(call.request.url), headers, body };
    },
    send: async (url, method) => {
      const { pathname, search } = new URL(url);
      return answers[`${method} ${pathname}${search}`] ?? answers[`${method} ${pathname}`];
    },
  });
  return { exchange, calls };
}

const routeOf = (call: SignCall | undefined) => {
  const url = new URL(call?.request.url ?? "http://x");
  return `${call?.request.method} ${url.pathname}`;
};

describe("the funding account", () => {
  it("is read on OKX and KuCoin only", () => {
    expect(FUNDING_EXCHANGES.every(hasFunding)).toBe(true);
    for (const id of ["binance", "bybit", "gate", "mexc", "bingx", "htx"] as const) {
      expect(hasFunding(id), id).toBe(false);
    }
  });

  it.each(FUNDING_EXCHANGES)("%s: reads the funding balances as exact text", async (id) => {
    const recorded = load(id);
    const { exchange, calls } = connected(id, recorded.answers);
    expect(await readFunding(id, exchange)).toEqual(recorded.expected.funding);
    expect(calls).toHaveLength(1);
    const url = new URL(calls[0]?.request.url ?? "http://x");
    if (id === "okx") expect(url.pathname).toBe("/api/v5/asset/balances");
    else expect(`${url.pathname}${url.search}`).toBe("/api/v1/accounts?type=main");
  });

  it("refuses the funding read of an exchange without one", async () => {
    const exchange = createExchange("binance", "http://stub.test");
    await expect(readFunding("binance", exchange)).rejects.toMatchObject({
      code: ErrorCode.OperationNotAllowed,
    });
  });
});

describe("a transfer from trading to funding", () => {
  it.each(FUNDING_EXCHANGES)(
    "%s: goes to the core inside its run, on the transfer path, and reads the id",
    async (id) => {
      const recorded = load(id);
      const { exchange, calls } = connected(id, recorded.answers, "run-1");
      const done = await submitTransfer(id, caller(exchange), ETH);
      expect(done).toEqual(recorded.expected.transfer);
      expect(calls).toHaveLength(1);
      expect(calls[0]?.run).toBe("run-1");
      expect(routeOf(calls[0])).toBe(recorded.transferRoute);
    },
  );

  it("writes only trading to funding of the same account, with the core's id", () => {
    const params = (id: ExchangeId) => transferCall(id, ETH).params;
    expect(params("okx")).toEqual({
      ccy: "ETH",
      amt: "0.2502",
      type: "0",
      from: "18",
      to: "6",
      clientId: "t0000000000000001",
    });
    expect(params("kucoin")).toEqual({
      clientOid: "t0000000000000001",
      currency: "ETH",
      amount: "0.2502",
      type: "INTERNAL",
      fromAccountType: "TRADE",
      toAccountType: "MAIN",
    });
    expect(() => transferCall("binance", ETH)).toThrow(
      expect.objectContaining({ code: ErrorCode.OperationNotAllowed }),
    );
  });

  it.each(FUNDING_EXCHANGES)("%s: an answer without an id is a refusal", (id) => {
    expect(() => readTransfer(id, load(id).transferRejected.body)).toThrow(RpcFailure);
  });

  it("takes the coin, the amount and the core's id, nothing else", () => {
    expect(parseTransfer(ETH)).toEqual(ETH);
    for (const bad of [
      { ...ETH, coin: "eth" },
      { ...ETH, amount: "1e3" },
      { ...ETH, amount: "0" },
      { ...ETH, clientId: "T-1" },
      { ...ETH, to: "18" },
      null,
    ]) {
      expect(() => parseTransfer(bad), JSON.stringify(bad)).toThrow(
        expect.objectContaining({ code: ErrorCode.InvalidParams }),
      );
    }
  });
});
