// The value chart of the balance tile (DB-01): a port of the prototype's `chart()` (screens/dashboard.js), compared
// with it by `chart-geometry.test.ts`. The SVG works in a 100 × 100 box stretched to the tile; the line keeps its
// width (`non-scaling-stroke`). Values are cents as numbers: they only place pixels, the screen's amounts are exact.

/** Room above and below the line: 14 % of the spread, 1 when the series is flat. */
const PAD = 0.14;
/** The three dashed lines and their labels, as parts of the height from the bottom. */
const TICKS = [0.85, 0.5, 0.15];
/** The point the reference's `chart-tip` state shows, as a part of the series. */
export const TIP_AT = 0.72;

export interface ChartGeometry {
  line: string;
  area: string;
  ticks: { top: number; cents: number }[];
}

function range(values: readonly number[]): { lo: number; hi: number } {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = (max - min) * PAD || 1;
  return { lo: min - pad, hi: max + pad };
}

/** The place of a point from the top, in hundredths of the drawing's height. */
export function pointTop(values: readonly number[], index: number): number {
  const { lo, hi } = range(values);
  return 100 - (((values[index] ?? lo) - lo) / (hi - lo)) * 100;
}

export function chartGeometry(values: readonly number[]): ChartGeometry {
  const { lo, hi } = range(values);
  const last = Math.max(values.length - 1, 1);
  const points = values.map(
    (_, i) => `${((i / last) * 100).toFixed(2)} ${pointTop(values, i).toFixed(2)}`,
  );
  const line = `M${points.join(" L")}`;
  const ticks = TICKS.map((k) => ({ top: 100 - k * 100, cents: lo + (hi - lo) * k }));
  return { line, area: `${line} L100 100 L0 100Z`, ticks };
}

/** The point nearest to a place across the chart (0 the left edge, 1 the right one). */
export function indexAt(fraction: number, count: number): number {
  return Math.max(0, Math.min(count - 1, Math.round(fraction * (count - 1))));
}

/** The tip turns to the left of its point past 70 % of the width, so it stays inside the tile. */
export function tipFlips(fraction: number): boolean {
  return fraction > 0.7;
}

/** The points named under the chart: the first, the middle one and the last. */
export function labelIndices(count: number): [number, number, number] {
  return [0, Math.round((count - 1) / 2), count - 1];
}
