import type { LogoName } from "./Logo";

/** The eight exchanges of v1 by their ccxt id (also the name of their logo), in the order of the reference (EX-01):
 * the exchanges screen and every menu of exchanges list them so. */
export const EXCHANGE_ORDER: readonly LogoName[] = [
  ...(["binance", "bybit", "kucoin", "gate"] as const),
  ...(["mexc", "okx", "bingx", "htx"] as const),
];

/** Where an exchange stands in that order; one the reference does not know comes last. */
export function exchangeRank(id: string): number {
  const at = EXCHANGE_ORDER.indexOf(id as LogoName);
  return at === -1 ? EXCHANGE_ORDER.length : at;
}

/** The logo of an exchange, when the reference has one for the id. */
export function exchangeLogo(id: string): LogoName | undefined {
  return EXCHANGE_ORDER.find((name) => name === id);
}
