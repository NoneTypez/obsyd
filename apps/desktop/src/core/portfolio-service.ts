import type {
  AssetQuote_Serialize,
  ChartPeriod,
  ChartPoint,
  PortfolioChart_Serialize,
  PortfolioError,
} from "./bindings";

/**
 * The value of the portfolio over a period (D03, ADR 0049): `points` has one snapshot per bucket of the period's
 * grid, oldest first, and is empty when there is nothing to draw; `latest` is the newest snapshot whatever its age
 * (`null` before the first refresh), so offline the total stays with its time. Amounts are exact.
 */
export type PortfolioChart = PortfolioChart_Serialize;
/** An asset held in wallets with its cached price, the 24 h change in basis points and the time of the fetch. */
export type AssetQuote = AssetQuote_Serialize;
export type { ChartPeriod, ChartPoint, PortfolioError };

/**
 * The dashboard reads (DB-01, DB-04, D6, D7). `network` is `null` for every network, a family (`evm`) or one network
 * key (`evm:42161`). The window rounds only for the screen and computes the change of a period from the points.
 * A refused call rejects with a `PortfolioError`.
 */
export interface PortfolioService {
  chart: (network: string | null, period: ChartPeriod) => Promise<PortfolioChart>;
  /** Up to eight assets by their value in wallets; an asset without a price is not listed. */
  quotes: () => Promise<AssetQuote[]>;
}
