// USD prices of the coins the core names (D01, ADR 0039), from the DefiLlama coins API without a key. A price is
// handed back as the exact text of its JSON number (the source text, never a float); the core reads and stores it.
// The confidence (text too) and the time of the price (whole seconds) go along: the core judges them (Q52, ADR 0040).
import { fromNetwork, params, url } from "./evm-data.ts";
import { gatedFetch } from "./net/gate.ts";
import { ErrorCode, type Handler, RpcFailure } from "./rpc.ts";

const TIMEOUT_MS = 10_000;
const MAX_COINS = 100;
/** `coingecko:ethereum`, `ethereum:0x…`, `ton:EQ…_…`, `sui:0x…::module::NAME`: a DefiLlama coin id, nothing that
 * could change the path or the list. */
const COIN = /^[a-z0-9-]+:[A-Za-z0-9_-]+(::[A-Za-z_][A-Za-z0-9_]*::[A-Za-z_][A-Za-z0-9_]*)?$/;
/** The joined list stays well inside the length a server takes in a path; the core cuts longer ones (N09). */
const MAX_LIST_CHARS = 3500;

type Quote = {
  price: string;
  /** The symbol the source gives the coin, for a found token whose chain did not say (N09). */
  symbol: string | null;
  change24h: string | null;
  confidence: string | null;
  timestamp: number | null;
};

function coins(value: unknown): string[] {
  const valid =
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= MAX_COINS &&
    value.every((coin) => typeof coin === "string" && COIN.test(coin)) &&
    value.join(",").length <= MAX_LIST_CHARS;
  if (!valid) throw new RpcFailure(ErrorCode.InvalidParams);
  return value as string[];
}

/** A JSON number as it was written (`1.25e-7` stays `1.25e-7`); a JSON string never becomes one. */
class NumberText {
  readonly text: string;
  constructor(text: string) {
    this.text = text;
  }
}

function numbersAsText(body: string): unknown {
  const reviver = (_key: string, value: unknown, context?: { source?: string }) =>
    typeof value === "number" ? new NumberText(context?.source ?? "") : value;
  return JSON.parse(body, reviver as (key: string, value: unknown) => unknown);
}

async function coinsOf(target: string): Promise<Record<string, unknown>> {
  const response = await gatedFetch(target, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error("status");
  const listed = params(numbersAsText(await response.text())).coins;
  if (typeof listed !== "object" || listed === null || Array.isArray(listed))
    throw new Error("malformed");
  return listed as Record<string, unknown>;
}

const numberText = (value: unknown) => (value instanceof NumberText ? value.text : null);

/** A field the source may leave out; when it is there it must be a JSON number. */
function optionalNumber(value: unknown): string | null {
  if (value === undefined) return null;
  const text = numberText(value);
  if (text === null) throw new Error("malformed");
  return text;
}

/** The time of a price: whole seconds since 1970, or nothing. */
function seconds(value: unknown): number | null {
  const text = optionalNumber(value);
  if (text === null) return null;
  if (!/^\d{1,15}$/.test(text)) throw new Error("malformed");
  return Number(text);
}

async function changes(target: string): Promise<Record<string, unknown>> {
  try {
    return await coinsOf(target);
  } catch {
    return {};
  }
}

function quotes(asked: string[], prices: Record<string, unknown>, moves: Record<string, unknown>) {
  const out: Record<string, Quote> = {};
  for (const coin of asked) {
    if (!(coin in prices)) continue;
    const quote = params(prices[coin]);
    const price = numberText(quote.price);
    if (price === null) throw new Error("malformed");
    out[coin] = {
      price,
      symbol: typeof quote.symbol === "string" && quote.symbol !== "" ? quote.symbol : null,
      change24h: numberText(moves[coin]),
      confidence: optionalNumber(quote.confidence),
      timestamp: seconds(quote.timestamp),
    };
  }
  return out;
}

const current: Handler = async (raw) => {
  const p = params(raw);
  const base = url(p.apiUrl).replace(/\/+$/, "");
  const asked = coins(p.coins);
  const list = asked.join(",");
  return fromNetwork(async () => {
    const prices = await coinsOf(`${base}/prices/current/${list}`);
    const moves = await changes(`${base}/percentage/${list}?period=24h`);
    return { prices: quotes(asked, prices, moves) };
  });
};

export function pricesHandlers(): Record<string, Handler> {
  return { "prices.current": current };
}
