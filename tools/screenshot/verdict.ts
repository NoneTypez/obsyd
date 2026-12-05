// The rules of the sweep (Z01): what a state's pixels and fit make of it.

/** At most this many differing pixels (past the channel threshold) is anti-aliasing, not a difference. */
export const MATCH_PX = 20;

export type Verdict = "match" | "agreed" | "new" | "fit-fail" | "a11y-fail" | "error";

/** A difference agreed with the owner: the reason, where it was agreed and how large it may be. */
export interface AgreedEntry {
  /** The largest number of differing pixels, over both languages, that the agreement covers. */
  maxPx: number;
  /** An ADR or an open question, e.g. "ADR 0034" or "Q45". */
  ref: string;
  reason: string;
}

export type Agreed = Record<string, AgreedEntry>;

export interface Measured {
  en: number;
  ru: number;
  /** Whether the page fits 1200×800: no page scroll, no sideways bar, overlays inside the window. */
  fit: { en: boolean; ru: boolean };
  /** Accessibility issues no exception excuses, over both languages (Z02). */
  a11y?: number;
  error?: string;
}

export function judge(name: string, measured: Measured, agreed: Agreed): Verdict {
  if (measured.error) return "error";
  if (!measured.fit.en || !measured.fit.ru) return "fit-fail";
  if ((measured.a11y ?? 0) > 0) return "a11y-fail";
  const pixels = Math.max(measured.en, measured.ru);
  if (pixels <= MATCH_PX) return "match";
  const entry = agreed[name];
  return entry && pixels <= entry.maxPx ? "agreed" : "new";
}

/** Agreed states that now match: their entry can go. */
export function staleAgreed(verdicts: Record<string, Verdict>, agreed: Agreed): string[] {
  return Object.keys(agreed).filter((name) => verdicts[name] === "match");
}

function entryOf(name: string, value: unknown): AgreedEntry {
  const entry = value as Partial<AgreedEntry>;
  if (typeof entry?.maxPx !== "number" || entry.maxPx <= 0)
    throw new Error(`${name}: maxPx must be a positive number`);
  if (typeof entry.ref !== "string" || !entry.ref)
    throw new Error(`${name}: ref (an ADR or a question) is missing`);
  if (typeof entry.reason !== "string" || !entry.reason)
    throw new Error(`${name}: reason is missing`);
  return { maxPx: entry.maxPx, ref: entry.ref, reason: entry.reason };
}

/** Reads `agreed.json`; every name must be a state of the reference list. */
export function parseAgreed(text: string, names: Set<string>): Agreed {
  const raw = JSON.parse(text) as Record<string, unknown>;
  const agreed: Agreed = {};
  for (const [name, value] of Object.entries(raw)) {
    if (!names.has(name)) throw new Error(`agreed.json: ${name} is not a state of states.json`);
    agreed[name] = entryOf(name, value);
  }
  return agreed;
}
