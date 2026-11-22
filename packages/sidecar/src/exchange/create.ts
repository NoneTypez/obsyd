import ccxt from "ccxt";

/** The exchanges of v1 (E01, ADR 0059): their ccxt ids. */
export const EXCHANGES = [
  "binance",
  "bybit",
  "okx",
  "kucoin",
  "gate",
  "mexc",
  "bingx",
  "htx",
] as const;
export type ExchangeId = (typeof EXCHANGES)[number];

export function isExchangeId(value: unknown): value is ExchangeId {
  return typeof value === "string" && (EXCHANGES as readonly string[]).includes(value);
}

/** A ccxt exchange: its implicit API methods are called by name. */
export type CcxtExchange = InstanceType<typeof ccxt.binance> & Record<string, unknown>;

const ORIGIN = /^https?:\/\/[^/]+/;

/** Replaces the origin of every API address, keeping the paths (`https://api.x.com/api/v3` → `<base>/api/v3`). */
function moveOrigins(node: unknown, origin: string): unknown {
  if (typeof node === "string") return node.replace(ORIGIN, origin);
  if (typeof node !== "object" || node === null) return node;
  const moved: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node)) moved[key] = moveOrigins(value, origin);
  return moved;
}

/**
 * A ccxt exchange without any key. With `baseUrl` (an origin, `http://127.0.0.1:port`) every request goes there
 * instead of the exchange, on the same paths: the stub exchange of the tests, or a test network. The core still
 * decides which hosts it signs for (ADR 0059).
 */
export function createExchange(id: ExchangeId, baseUrl?: string): CcxtExchange {
  const exchange = new ccxt[id]({ enableRateLimit: false }) as unknown as CcxtExchange;
  // KuCoin: no partner signature (ccxt signs one with its own partner key); the core signs ours only.
  if (id === "kucoin") (exchange.options as Record<string, unknown>).partner = {};
  if (baseUrl !== undefined) {
    const origin = new URL(baseUrl).origin;
    const urls = exchange.urls as Record<string, unknown>;
    urls.api = moveOrigins(urls.api, origin);
    if (id === "htx") {
      // HTX signs its host name: the stub's host must be in the request it signs.
      const host = new URL(origin).host;
      const record = exchange as unknown as Record<string, unknown>;
      record.hostname = host;
      urls.hostnames = { contract: host, spot: host };
    }
  }
  return exchange;
}
