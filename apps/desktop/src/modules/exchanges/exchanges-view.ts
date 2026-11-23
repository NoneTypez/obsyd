import type { ExchangeRow, ExchangeStatus } from "../../core/exchanges-service";
import type { LogoName } from "../../ui/brand/Logo";

/** One of the eight exchanges of v1: its ccxt id (also its logo), its own name and whether its key has a passphrase. */
export interface ExchangeInfo {
  id: LogoName;
  name: string;
  passphrase: boolean;
  /** `false`: the core has no withdrawals on this exchange (HTX does not sign the body of one, ADR 0065). */
  withdrawals?: false;
}

/** The exchanges in the order of the reference (EX-01). Names are proper names, the same in every language. */
export const EXCHANGES: readonly ExchangeInfo[] = [
  { id: "binance", name: "Binance", passphrase: false },
  { id: "bybit", name: "Bybit", passphrase: false },
  { id: "kucoin", name: "KuCoin", passphrase: true },
  { id: "gate", name: "Gate", passphrase: false },
  { id: "mexc", name: "MEXC", passphrase: false },
  { id: "okx", name: "OKX", passphrase: true },
  { id: "bingx", name: "BingX", passphrase: false },
  { id: "htx", name: "HTX", passphrase: false, withdrawals: false },
];

export function exchangeInfo(id: string): ExchangeInfo | undefined {
  return EXCHANGES.find((exchange) => exchange.id === id);
}

/** A row of the screen: the exchange, the core's row when it has an account, and its status. */
export interface ExchangeView {
  info: ExchangeInfo;
  row: ExchangeRow | null;
  status: ExchangeStatus | "off";
}

/** All eight in their order; the core lists only the connected ones. */
export function exchangeViews(rows: readonly ExchangeRow[]): ExchangeView[] {
  return EXCHANGES.map((info) => {
    const row = rows.find((candidate) => candidate.exchange === info.id) ?? null;
    return { info, row, status: row ? row.status : "off" };
  });
}
