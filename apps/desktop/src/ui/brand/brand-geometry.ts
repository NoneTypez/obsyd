// The geometry of the OBSYD marks, ported from the prototype's builder (prototype/brand.js, docs/BRAND.md): the
// Hex symbol (two C-shaped ribbons in a 900-unit space) and the Metal wordmark (wide letters, caps 40 high).
// brand-reference.test.tsx renders our marks and compares them with that builder, so the two cannot drift.

type Point = readonly [number, number];

/** Two decimals, as numbers print in the prototype (`Number(x.toFixed(2))`). */
export const f2 = (x: number) => Number(x.toFixed(2));

/** A polygon with rounded corners: each corner is cut by `r` along both edges and joined with a quadratic curve. */
function rounded(points: readonly Point[], r: number): string {
  const n = points.length;
  let d = "";
  points.forEach((c, i) => {
    const p = points[(i + n - 1) % n] as Point;
    const q = points[(i + 1) % n] as Point;
    const a = [c[0] - p[0], c[1] - p[1]] as const;
    const b = [q[0] - c[0], q[1] - c[1]] as const;
    const la = Math.hypot(a[0], a[1]);
    const lb = Math.hypot(b[0], b[1]);
    const k = Math.min(r, la / 2, lb / 2);
    const s = [c[0] - (a[0] / la) * k, c[1] - (a[1] / la) * k];
    const e = [c[0] + (b[0] / lb) * k, c[1] + (b[1] / lb) * k];
    d += `${i ? "L" : "M"}${f2(s[0] ?? 0)} ${f2(s[1] ?? 0)}Q${f2(c[0])} ${f2(c[1])} ${f2(e[0] ?? 0)} ${f2(e[1] ?? 0)}`;
  });
  return `${d}Z`;
}

// biome-ignore format: point lists read better in rows
const R1: Point[] = [
  [188, 303], [545, 92], [838, 263], [838, 335], [628, 205], [300, 412], [300, 444], [478, 548],
  [400, 594], [188, 470],
];
// biome-ignore format: point lists read better in rows
const R2: Point[] = [
  [520, 342], [618, 286], [838, 420], [838, 548], [495, 778], [195, 595], [196, 540], [250, 572],
  [400, 660], [700, 490], [700, 445],
];

/** The symbol's faces; `wall`, `under` and `tab` are drawn only in the steel version. */
export const SYMBOL = {
  viewBox: "140 50 760 780",
  wall: rounded(
    [
      [838, 335],
      [838, 420],
      [618, 290],
      [628, 205],
    ],
    6,
  ),
  under: rounded(
    [
      [188, 470],
      [196, 595],
      [495, 778],
      [470, 778],
      [214, 610],
    ],
    10,
  ),
  lower: rounded(R2, 22),
  upper: rounded(R1, 22),
  tab: rounded(
    [
      [520, 342],
      [618, 286],
      [700, 336],
      [700, 445],
    ],
    14,
  ),
};

/** Height of the symbol drawn `size` wide (its box is 760 × 780). */
export const symbolHeight = (size: number) => f2((size * 780) / 760);

export { type WordmarkGeometry, wordmark } from "./wordmark-geometry";
