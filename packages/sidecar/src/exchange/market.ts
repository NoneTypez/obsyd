// The rules of one spot pair and its last price (E07, ADR 0064), read without loading every market: the
// exchange's public question about one symbol (KuCoin has none in ccxt: one list of the USDS market) and its
// ticker. Public requests are not signed. Every number is exact decimal text; an exchange that gives digits
// of precision instead of a step (MEXC price, Gate) gets the step `10^-digits`.
import { ErrorCode, RpcFailure } from "../rpc.ts";
import type { ExchangeId } from "./create.ts";
import { decimal } from "./decimal.ts";
import type { Call } from "./read.ts";

export interface MarketRules {
  /** The least quantity of the base asset in one order ("0" when the exchange names none). */
  minQty: string;
  /** The step of a quantity. */
  qtyStep: string;
  /** The least value of an order in the quote asset ("0" when none). */
  minNotional: string;
  /** The step of a price. */
  priceStep: string;
  /** The last price in the quote asset. */
  last: string;
}

type Node = Record<string, unknown>;

function at(node: unknown, ...path: (string | number)[]): unknown {
  let current = node;
  for (const key of path) {
    if (typeof current !== "object" || current === null) return undefined;
    current = (current as Record<string | number, unknown>)[key];
  }
  return current;
}

const missing = (): never => {
  throw new RpcFailure(ErrorCode.ExchangeRefused);
};
const num = (value: unknown): string => decimal(typeof value === "number" ? String(value) : value);
const optional = (value: unknown): string =>
  value === undefined || value === null ? "0" : num(value);

/** `4` → `"0.0001"`, `0` → `"1"`. */
export function stepOfDigits(value: unknown): string {
  const digits = typeof value === "number" ? value : Number.parseInt(String(value), 10);
  if (!Number.isInteger(digits) || digits < 0 || digits > 30) missing();
  return digits === 0 ? "1" : `0.${"0".repeat(digits - 1)}1`;
}

function find(list: unknown, key: string, symbol: string): Node {
  const found = Array.isArray(list) ? list.find((item) => at(item, key) === symbol) : undefined;
  return (found as Node | undefined) ?? missing();
}

function filter(info: Node, type: string): Node | undefined {
  const filters = at(info, "filters");
  return Array.isArray(filters)
    ? (filters.find((f) => at(f, "filterType") === type) as Node)
    : undefined;
}

type Reader = (call: Call, symbol: string) => Promise<MarketRules>;

const READERS: Record<Exclude<ExchangeId, "htx">, Reader> = {
  binance: async (call, symbol) => {
    const info = find(
      at(await call("publicGetExchangeInfo", { symbol }), "symbols"),
      "symbol",
      symbol,
    );
    const lot = filter(info, "LOT_SIZE") ?? missing();
    const notional = filter(info, "NOTIONAL") ?? filter(info, "MIN_NOTIONAL");
    const price = await call("publicGetTickerPrice", { symbol });
    return {
      minQty: num(lot.minQty),
      qtyStep: num(lot.stepSize),
      minNotional: optional(notional?.minNotional),
      priceStep: num((filter(info, "PRICE_FILTER") ?? missing()).tickSize),
      last: num(at(price, "price")),
    };
  },
  mexc: async (call, symbol) => {
    const info = find(
      at(await call("spotPublicGetExchangeInfo", { symbol }), "symbols"),
      "symbol",
      symbol,
    );
    const price = await call("spotPublicGetTickerPrice", { symbol });
    return {
      minQty: num(info.baseSizePrecision),
      qtyStep: num(info.baseSizePrecision),
      minNotional: optional(info.quoteAmountPrecision),
      priceStep: stepOfDigits(info.quotePrecision),
      last: num(at(price, "price")),
    };
  },
  bingx: async (call, symbol) => {
    const reply = await call("spotV1PublicGetCommonSymbols", { symbol });
    const info = find(at(reply, "data", "symbols"), "symbol", symbol);
    const ticker = find(
      at(await call("spotV1PublicGetTicker24hr", { symbol }), "data"),
      "symbol",
      symbol,
    );
    return {
      minQty: optional(info.minQty),
      qtyStep: num(info.stepSize),
      minNotional: optional(info.minNotional),
      priceStep: num(info.tickSize),
      last: num(ticker.lastPrice),
    };
  },
  bybit: async (call, symbol) => {
    const params = { category: "spot", symbol };
    const info = find(
      at(await call("publicGetV5MarketInstrumentsInfo", params), "result", "list"),
      "symbol",
      symbol,
    );
    const ticker = find(
      at(await call("publicGetV5MarketTickers", params), "result", "list"),
      "symbol",
      symbol,
    );
    return {
      minQty: optional(at(info, "lotSizeFilter", "minOrderQty")),
      qtyStep: num(at(info, "lotSizeFilter", "basePrecision")),
      minNotional: optional(at(info, "lotSizeFilter", "minOrderAmt")),
      priceStep: num(at(info, "priceFilter", "tickSize")),
      last: num(ticker.lastPrice),
    };
  },
  okx: async (call, symbol) => {
    const reply = await call("publicGetPublicInstruments", { instType: "SPOT", instId: symbol });
    const info = find(at(reply, "data"), "instId", symbol);
    const ticker = find(
      at(await call("publicGetMarketTicker", { instId: symbol }), "data"),
      "instId",
      symbol,
    );
    return {
      minQty: optional(info.minSz),
      qtyStep: num(info.lotSz),
      minNotional: "0",
      priceStep: num(info.tickSz),
      last: num(ticker.last),
    };
  },
  kucoin: async (call, symbol) => {
    const info = find(
      at(await call("publicGetSymbols", { market: "USDS" }), "data"),
      "symbol",
      symbol,
    );
    const level1 = await call("publicGetMarketOrderbookLevel1", { symbol });
    return {
      minQty: optional(info.baseMinSize),
      qtyStep: num(info.baseIncrement),
      minNotional: optional(info.minFunds),
      priceStep: num(info.priceIncrement),
      last: num(at(level1, "data", "price")),
    };
  },
  gate: async (call, symbol) => {
    const info = (await call("publicSpotGetCurrencyPairsCurrencyPair", {
      currency_pair: symbol,
    })) as Node;
    const ticker = find(
      await call("publicSpotGetTickers", { currency_pair: symbol }),
      "currency_pair",
      symbol,
    );
    return {
      minQty: optional(info.min_base_amount),
      qtyStep: stepOfDigits(info.amount_precision),
      minNotional: optional(info.min_quote_amount),
      priceStep: stepOfDigits(info.precision),
      last: num(ticker.last),
    };
  },
};

/** The rules and last price of `symbol` (in the exchange's form) on `id`. */
export function readMarket(id: ExchangeId, call: Call, symbol: string): Promise<MarketRules> {
  if (id === "htx") throw new RpcFailure(ErrorCode.OperationNotAllowed);
  return READERS[id](call, symbol);
}
