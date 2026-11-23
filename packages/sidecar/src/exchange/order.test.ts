import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ErrorCode, RpcFailure } from "../rpc.ts";
import { createExchange, type ExchangeId } from "./create.ts";
import { delegateSigning, type SignCall, type SignedRequest } from "./delegate.ts";
import { type MarketRules, readMarket, stepOfDigits } from "./market.ts";
import { type OrderInput, orderCall, placeOrder, readPlaced } from "./order.ts";
import { caller } from "./read.ts";

const ORDER_EXCHANGES = ["binance", "bybit", "okx", "kucoin", "gate", "mexc", "bingx"] as const;

interface Fixture {
  answers: Record<string, unknown>;
  orderRejected: { status: number; body: unknown };
  expected: { order: { status: string } };
}

const load = <T>(name: string): T =>
  JSON.parse(
    readFileSync(new URL(`../../test/fixtures/exchanges/${name}.json`, import.meta.url), "utf8"),
  ) as T;

const SELL: OrderInput = {
  symbol: "ARBUSDT",
  side: "sell",
  kind: "market",
  amount: "1000",
  clientId: "o0000000000000001",
};

/** Real ccxt; the core's signature is a stand-in, the answer comes from the recorded answers. */
function placing(id: ExchangeId, answers: Record<string, unknown>) {
  const calls: SignCall[] = [];
  const exchange = createExchange(id, "http://stub.test");
  delegateSigning(exchange, {
    exchange: id,
    account: "a",
    run: "run-1",
    sign: async (call) => {
      calls.push(call);
      const fill = (text: string) => text.replaceAll(/OBSYD_[A-Z_]+/g, "x");
      const headers = Object.fromEntries(
        Object.entries(call.request.headers).map(([name, value]) => [name, fill(value)]),
      );
      const body = call.request.body === null ? null : fill(call.request.body);
      const signed: SignedRequest = { url: fill(call.request.url), headers, body };
      return signed;
    },
    send: async (url, method) => answers[`${method} ${new URL(url).pathname}`],
  });
  return { exchange, calls };
}

describe("placing a spot order", () => {
  it.each(ORDER_EXCHANGES)(
    "%s: goes to the core inside its run and reads the answer",
    async (id) => {
      const recorded = load<Fixture>(id);
      const { exchange, calls } = placing(id, recorded.answers);
      const order = {
        ...SELL,
        symbol:
          id === "okx" || id === "kucoin" || id === "bingx"
            ? "ARB-USDT"
            : id === "gate"
              ? "ARB_USDT"
              : "ARBUSDT",
      };
      const placed = await placeOrder(id, caller(exchange), order);
      expect(placed.status).toBe(recorded.expected.order.status);
      expect(placed.orderId).not.toBe("");
      expect(calls).toHaveLength(1);
      expect(calls[0]?.run).toBe("run-1");
      expect(calls[0]?.request.method).toBe("POST");
    },
  );

  it.each(ORDER_EXCHANGES)("%s: an answer without an order is a refusal", (id) => {
    const recorded = load<Fixture>(id);
    expect(() => readPlaced(id, recorded.orderRejected.body)).toThrow(RpcFailure);
  });

  it("names the base unit at market where the exchange would buy in the quote unit", () => {
    const buy: OrderInput = { ...SELL, side: "buy" };
    expect(orderCall("bybit", buy).params).toMatchObject({
      marketUnit: "baseCoin",
      orderType: "Market",
    });
    expect(orderCall("okx", buy).params).toMatchObject({ tgtCcy: "base_ccy", ordType: "market" });
    expect(orderCall("gate", buy).params).toMatchObject({ amount: "1000", time_in_force: "ioc" });
    const limit: OrderInput = { ...SELL, kind: "limit", price: "0.83" };
    expect(orderCall("bybit", limit).params).not.toHaveProperty("marketUnit");
    expect(orderCall("okx", limit).params).toMatchObject({ px: "0.83" });
    expect(orderCall("binance", limit).params).toMatchObject({ price: "0.83", timeInForce: "GTC" });
    expect(orderCall("gate", limit).params).toMatchObject({ price: "0.83", time_in_force: "gtc" });
  });

  it("refuses HTX: its signature does not cover the order", () => {
    expect(() => orderCall("htx", SELL)).toThrow(
      expect.objectContaining({ code: ErrorCode.OperationNotAllowed }),
    );
  });
});

describe("the rules of a pair", () => {
  const PUBLIC = load<{ answers: Record<string, unknown>; expected: Record<string, MarketRules> }>(
    "public",
  );
  const SYMBOL: Record<string, string> = {
    binance: "ARBUSDT",
    mexc: "ARBUSDT",
    bybit: "ARBUSDT",
    okx: "ARB-USDT",
    kucoin: "ARB-USDT",
    bingx: "ARB-USDT",
    gate: "ARB_USDT",
  };

  it.each(ORDER_EXCHANGES)("%s: one public question, exact text", async (id) => {
    const exchange = createExchange(id, "http://stub.test");
    const asked: string[] = [];
    (exchange as unknown as { fetch: unknown }).fetch = async (url: string, method: string) => {
      const route = `${method} ${new URL(url).pathname}`;
      asked.push(route);
      if (!(route in PUBLIC.answers)) throw new Error(`no answer for ${route}`);
      return PUBLIC.answers[route];
    };
    const rules = await readMarket(id, caller(exchange), SYMBOL[id] ?? "");
    expect(rules).toEqual(PUBLIC.expected[id]);
    expect(asked).toHaveLength(2);
  });

  it("turns digits of precision into a step", () => {
    expect(stepOfDigits(4)).toBe("0.0001");
    expect(stepOfDigits(0)).toBe("1");
    expect(() => stepOfDigits(-1)).toThrow(RpcFailure);
  });
});
