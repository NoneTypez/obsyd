// USD prices of the coins the core names (D01, ADR 0039), from the DefiLlama coins API without a key. A price is
// handed back as the exact text of its JSON number (the source text, never a float); the core reads and stores it.
import { fromNetwork, params, url } from "./evm-data.ts";
import { ErrorCode, type Handler, RpcFailure } from "./rpc.ts";

const TIMEOUT_MS = 10_000;
const MAX_COINS = 100;
/** `coingecko:ethereum`, `ethereum:0x…`: a DefiLlama coin id, nothing that could change the path or the list. */
const COIN = /^[a-z0-9-]+:[A-Za-z0-9-]+$/;

type Quote = { price: string; change24h: string | null };

function coins(value: unknown): string[] {
  const valid =
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= MAX_COINS &&
    value.every((coin) => typeof coin === "string" && COIN.test(coin));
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
  const response = await fetch(target, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error("status");
  const listed = params(numbersAsText(await response.text())).coins;
  if (typeof listed !== "object" || listed === null || Array.isArray(listed))
    throw new Error("malformed");
  return listed as Record<string, unknown>;
}

const numberText = (value: unknown) => (value instanceof NumberText ? value.text : null);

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
    const price = numberText(params(prices[coin]).price);
    if (price === null) throw new Error("malformed");
    out[coin] = { price, change24h: numberText(moves[coin]) };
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
