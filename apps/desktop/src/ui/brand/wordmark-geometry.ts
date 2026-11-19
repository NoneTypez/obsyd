// The Metal wordmark: wide letters on a flat grid, caps 40 high; "bold" (stroke 7.2) and "thin" (stroke 3.4, from
// 150 px wide). Ported expression by expression from prototype/brand.js `word()`, so the numbers print the same.

const f2 = (x: number) => Number(x.toFixed(2));

export type WordmarkWeight = "thin" | "bold";

export type WordmarkGeometry = {
  /** Each letter's path and its left edge. */
  letters: { d: string; x: number }[];
  stroke: number;
  /** The light edge line over each stroke: its width and how far up it sits. */
  edge: { width: number; shift: number };
  viewBox: string;
  /** Height of the mark drawn `width` wide. */
  heightAt: (width: number) => number;
};

const H = 40;

/** The lines every letter is drawn on: top, middle and bottom of the stroke, the two bowl radii, the stem. */
function grid(thin: boolean) {
  const s = thin ? 3.4 : 7.2;
  const yt = s / 2;
  const ym = H / 2;
  const yb = H - s / 2;
  return { thin, s, yt, ym, yb, r1: (ym - yt) / 2, r2: (yb - ym) / 2, stem: thin ? f2(s / 2) : 0 };
}

type Grid = ReturnType<typeof grid>;
/** A letter: its path and the advance to the next one. */
type Letter = [d: string, advance: number];

/** O: a stadium. */
function letterO({ thin, s, yt, yb }: Grid): Letter {
  const w = thin ? 79 : 82;
  const r = (H - s) / 2;
  const l = f2(s / 2 + r);
  const rt = f2(w - s / 2 - r);
  return [`M${l} ${yt}H${rt}A${r} ${r} 0 0 1 ${rt} ${yb}H${l}A${r} ${r} 0 0 1 ${l} ${yt}Z`, w];
}

/** B: two stacked bowls, open on the left (bold) or with a stem (thin). */
function letterB({ thin, s, yt, ym, yb, r1, r2, stem }: Grid): Letter {
  const w = thin ? 66 : 52;
  const top = `M${stem} ${yt}H${f2(w - r1)}A${r1} ${r1} 0 0 1 ${f2(w - r1)} ${f2(ym)}H${stem}`;
  const low = `M${stem} ${f2(ym)}H${f2(w - r2)}A${r2} ${r2} 0 0 1 ${f2(w - r2)} ${yb}H${stem}`;
  return [`${thin ? `M${f2(s / 2)} ${yt}V${yb}` : ""}${top}${low}`, w];
}

/** S: a flat S, two arcs joined by a middle bar. */
function letterS({ thin, yt, ym, yb, r1, r2 }: Grid): Letter {
  const w = thin ? 60 : 56;
  const upper = `M${w} ${yt}H${f2(r1)}A${r1} ${r1} 0 0 0 ${f2(r1)} ${f2(ym)}`;
  const lower = `H${f2(w - r2)}A${r2} ${r2} 0 0 1 ${f2(w - r2)} ${yb}H0`;
  return [upper + lower, w];
}

/** Y: two arms and a stem; the thin one ends in a long blade below the baseline. */
function letterY({ thin, s, ym }: Grid): Letter {
  const w = thin ? 62 : 58;
  if (thin)
    return [`M${f2(w * 0.52)} ${f2(ym * 0.9)}L2 0M${f2(w)} -1L${f2(w * 0.08)} ${f2(H + 14)}`, w];
  const arm = (from: number) => `M${f2(from)} 0L${f2(w / 2)} ${f2(ym + 2)}`;
  return [`${arm(s * 0.45)}${arm(w - s * 0.45)}M${f2(w / 2)} ${f2(ym)}V${H}`, w];
}

/** D: a reversed C, open on the left. */
function letterD({ thin, yt, yb }: Grid): Letter {
  const w = thin ? 76 : 68;
  const r = (yb - yt) / 2;
  return [`M0 ${yt}H${f2(w - r)}A${f2(r)} ${f2(r)} 0 0 1 ${f2(w - r)} ${yb}H0`, w];
}

function build(thin: boolean): WordmarkGeometry {
  const g = grid(thin);
  const gap = thin ? 5 : 4.5;
  // The space after each letter, as the prototype sets it (the S, Y and D have their own).
  const after = [gap, gap, thin ? 3 : 1, thin ? 2 : -4, 0];
  const letters: { d: string; x: number }[] = [];
  let x = 0;
  [letterO, letterB, letterS, letterY, letterD].forEach((letter, i) => {
    const [d, w] = letter(g);
    letters.push({ d, x: f2(x) });
    x += w + (after[i] ?? 0);
  });
  const total = f2(x);
  return {
    letters,
    stroke: g.s,
    edge: { width: f2(g.s * 0.18), shift: f2(-g.s * 0.3) },
    viewBox: `-4 -4 ${f2(total + 8)} ${H + 22}`,
    heightAt: (width) => f2((width * (H + 22)) / (total + 8)),
  };
}

const WORDMARKS: Record<WordmarkWeight, WordmarkGeometry> = {
  thin: build(true),
  bold: build(false),
};

export const wordmark = (weight: WordmarkWeight) => WORDMARKS[weight];
