// The smart amount of the prototype (amount.js), in floats as the prototype computes it: the stub core draws the
// reference with it. The Rust core has its own in exact decimals (`commands/exchange_transfer/amount.rs`).

export type AmountKind = "exact" | "percent" | "range" | "range-percent" | "all";
export type AmountError = "empty" | "syntax" | "mixed" | "order" | "percent" | "zero" | "decimals";

export interface Parsed {
  kind: AmountKind;
  from: number;
  to: number | null;
  decimals: number;
}

const NUM = "(\\d+(?:[.,]\\d+)?)";
const DASH = "[-–—]";
const quoted = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const decimalsOf = (text: string) => /[.,](\d+)$/.exec(text)?.[1]?.length ?? 0;
const toNumber = (text: string) => Number(text.replace(",", "."));
const round = (x: number, d: number) => Number(x.toFixed(d));
const floorTo = (x: number, d: number) => Math.floor(x * 10 ** d + 1e-9) / 10 ** d;

/** What `text` means; `words` are the words for the whole balance (the catalog's `tx.amount.words`). */
export function parseAmount(
  text: string,
  words: string[],
  maxDecimals: number,
): Parsed | AmountError {
  if (!text.trim()) return "empty";
  const all = words.map(quoted).join("|");
  const pattern = `^\\s*(?:(${all})|${NUM}\\s*(%)?\\s*(?:${DASH}\\s*${NUM}\\s*(%)?)?)\\s*$`;
  const m = new RegExp(pattern, "i").exec(text);
  if (!m) return "syntax";
  if (m[1]) return { kind: "all", from: 0, to: null, decimals: 0 };
  const [first = "", second] = [m[2], m[4]];
  const range = second !== undefined;
  const percent = Boolean(m[3]);
  if (range && percent !== Boolean(m[5])) return "mixed";
  const from = toNumber(first);
  const to = range ? toNumber(second) : null;
  if (decimalsOf(first) > maxDecimals || (range && decimalsOf(second) > maxDecimals)) {
    return "decimals";
  }
  if (!(from > 0) || (to !== null && !(to > 0))) return "zero";
  if (percent && (from > 100 || (to !== null && to > 100))) return "percent";
  if (to !== null && from >= to) return "order";
  const kind = range ? (percent ? "range-percent" : "range") : percent ? "percent" : "exact";
  return { kind, from, to, decimals: Math.max(decimalsOf(first), range ? decimalsOf(second) : 0) };
}

/** A number in [0, 1) for a roll and a key (FNV-1a, then one mulberry32 step): the same roll, the same amounts. */
export function draw(roll: number, key: string): number {
  let h = 2166136261;
  const text = `${roll}:${key}`;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h = (h + 0x6d2b79f5) | 0;
  let t = Math.imul(h ^ (h >>> 15), 1 | h);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export interface Draw {
  roll: number;
  key: string;
  maxDecimals: number;
  reserve: number;
}

/** The amount for one source that holds `balance`. */
export function amountFor(p: Parsed, balance: number, d: Draw): number {
  const shown = Math.min(d.maxDecimals, 6);
  const r = draw(d.roll, d.key);
  const to = p.to ?? p.from;
  if (p.kind === "exact") return p.from;
  if (p.kind === "percent") return floorTo((balance * p.from) / 100, shown);
  if (p.kind === "all") return floorTo(Math.max(0, balance - d.reserve), shown);
  if (p.kind === "range") {
    return round(p.from + (to - p.from) * r, Math.min(d.maxDecimals, Math.max(3, p.decimals)));
  }
  return floorTo((balance * (p.from + (to - p.from) * r)) / 100, shown);
}

/** `ok`, or `low` when the source cannot cover the amount (with the reserve on top), or `zero`. */
export function fitOf(p: Parsed, amount: number, balance: number, reserve: number) {
  if (!(amount > 0)) return "zero";
  return amount + (p.kind === "all" ? 0 : reserve) > balance + 1e-12 ? "low" : "ok";
}
