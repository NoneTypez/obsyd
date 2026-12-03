import type { ChartPoint } from "../../../core/portfolio-service";
import type { UsdAmount } from "../../../core/wallets-service";

// The numbers of the balance tile (DB-01): the change over the period from the first to the last point, exact
// (BigInt over the core's digits), its share in tenths of a percent, and the series in cents for the drawing only.

export interface Change {
  negative: boolean;
  /** The size of the change, exact. */
  abs: UsdAmount;
  /** The change as a share of the first point, rounded to a tenth of a percent (0.073 is 7.3 %). */
  share: number;
}

/** A chart needs two points; one snapshot is not yet a history (criterion 1 of B03). */
export function hasHistory(points: readonly ChartPoint[]): boolean {
  return points.length >= 2;
}

const scaled = (usd: UsdAmount, decimals: number) =>
  BigInt(usd.raw) * 10n ** BigInt(decimals - usd.decimals);

export function changeOf(points: readonly ChartPoint[]): Change | null {
  const first = points[0]?.usd;
  const last = points.at(-1)?.usd;
  if (!first || !last || points.length < 2) return null;
  const decimals = Math.max(first.decimals, last.decimals);
  const from = scaled(first, decimals);
  const delta = scaled(last, decimals) - from;
  const size = delta < 0n ? -delta : delta;
  // Thousandths of the first point, half away from zero.
  const thousandths = from === 0n ? 0n : (size * 2000n + from) / (2n * from);
  const share = Number(thousandths) / 1000;
  return {
    negative: delta < 0n,
    abs: { raw: size.toString(), decimals },
    share: delta < 0n ? -share : share,
  };
}

/** The points in cents as numbers: they only place the line. */
export function centsSeries(points: readonly ChartPoint[]): number[] {
  return points.map((p) => Number(p.usd.raw) / 10 ** (p.usd.decimals - 2));
}
