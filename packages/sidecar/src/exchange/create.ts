import ccxt from "ccxt";

/** The exchanges of the signing spike (T00f, ADR 0028). E01 adds the other five. */
export const SPIKE_EXCHANGES = ["binance", "bybit", "okx"] as const;
export type SpikeExchange = (typeof SPIKE_EXCHANGES)[number];

export function isSpikeExchange(value: unknown): value is SpikeExchange {
  return typeof value === "string" && (SPIKE_EXCHANGES as readonly string[]).includes(value);
}

type AnyExchange = InstanceType<typeof ccxt.binance> &
  InstanceType<typeof ccxt.bybit> &
  InstanceType<typeof ccxt.okx>;

/**
 * A ccxt exchange without any key. With `baseUrl` every private REST request goes there instead of the
 * exchange (the stub exchange of the tests).
 */
export function createExchange(id: SpikeExchange, baseUrl?: string): AnyExchange {
  const exchange = new ccxt[id]({ enableRateLimit: false }) as AnyExchange;
  if (baseUrl !== undefined) {
    const api = exchange.urls.api as Record<string, unknown>;
    if (id === "binance") api.private = `${baseUrl}/api/v3`;
    if (id === "bybit") api.private = baseUrl;
    if (id === "okx") api.rest = baseUrl;
  }
  return exchange;
}
