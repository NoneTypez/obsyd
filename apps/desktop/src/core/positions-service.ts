import type { UsdAmount } from "./bindings";

/**
 * An open futures position on an exchange (DB-06, B04, ADR 0106). The core of v1 reads no futures: only the stub
 * core serves this contract (the reference `futures` state), so in the application the tile stays hidden
 * (`onlyWithData`) until a task after v1 adds the core's read. Prices are exact decimal text; the result is signed
 * integer cents (`raw` may start with `-`).
 */
export interface FuturesPosition {
  id: string;
  pair: string;
  side: "long" | "short";
  leverage: number;
  /** An exchange id of `ExchangeId` (its logo and name). */
  exchange: string;
  /** The exchange's proper name, as the core names it. */
  exchangeName: string;
  size: UsdAmount;
  entry: string;
  mark: string;
  liquidation: string;
  pnl: UsdAmount;
  /** How far the mark price is from liquidation, in basis points. */
  distanceBp: number;
  /** The price is close to liquidation. */
  atRisk: boolean;
}

export interface PositionsService {
  list: () => Promise<FuturesPosition[]>;
}
