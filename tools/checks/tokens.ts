// check:tokens: no literal colors, sizes, durations or z-index values outside tokens.css.
// A port of the literal detection that froze the reference (design notes: tokens script).

export type LiteralKind = "color" | "px" | "ms" | "s" | "em" | "rem" | "vh" | "vw" | "z-index";

export interface Literal {
  file: string;
  line: number;
  kind: LiteralKind;
  text: string;
  /** Why the literal is allowed; empty for a violation. */
  allowed: string;
}

const COLOR = /#[0-9a-fA-F]{3,8}\b|\brgba?\([^)]*\)|\bhsla?\([^)]*\)/g;
const CSS_UNIT = /(?<![\w-])(\d*\.?\d+)(px|ms|s|em|rem|vh|vw)\b/g;
const TS_PX = /(?<![\w-])(\d*\.?\d+)(px)\b/g;
const Z_INDEX = /z-index:\s*(-?\d+)/g;

/** Replaces comments with spaces, so that line numbers stay the same. */
function blankComments(source: string, lineComments: boolean): string {
  const blank = (match: string) => match.replace(/[^\n]/g, " ");
  const noBlocks = source.replace(/\/\*[\s\S]*?\*\//g, blank);
  return lineComments
    ? noBlocks.replace(/(^|[^:])\/\/.*$/gm, (m, lead: string) => lead + blank(m.slice(lead.length)))
    : noBlocks;
}

function allowedReason(kind: LiteralKind, text: string): string {
  if ((kind === "ms" || kind === "s") && /^(0|0\.01)(ms|s)$/.test(text)) {
    return "zero duration (prefers-reduced-motion, freeze)";
  }
  if (kind === "vh" && text === "100vh") return "window height";
  if (kind === "z-index" && /(-1|0|1)$/.test(text))
    return "local stacking order inside a component";
  return "";
}

function isZeroPx(amount: string, unit: string): boolean {
  return /^0(px)?$/.test(amount + (unit === "px" ? "" : unit));
}

function scanLine(code: string, isCss: boolean): Omit<Literal, "file" | "line">[] {
  const found: Omit<Literal, "file" | "line">[] = [];
  for (const m of code.matchAll(COLOR)) {
    if (/^#\d+$/.test(m[0]) && !isCss) continue; // "#39" in code is not a color
    found.push({ kind: "color", text: m[0], allowed: "" });
  }
  const units = isCss ? CSS_UNIT : TS_PX;
  for (const m of code.matchAll(units)) {
    const [text, amount = "", unit = ""] = m;
    if (isCss && isZeroPx(amount, unit)) continue;
    const kind = unit as LiteralKind;
    found.push({ kind, text, allowed: allowedReason(kind, text) });
  }
  if (isCss) {
    for (const m of code.matchAll(Z_INDEX)) {
      found.push({ kind: "z-index", text: m[0], allowed: allowedReason("z-index", m[0]) });
    }
  }
  return found;
}

export function scanSource(file: string, source: string): Literal[] {
  const isCss = file.endsWith(".css");
  const lines = blankComments(source, !isCss).split("\n");
  return lines.flatMap((code, index) =>
    scanLine(code, isCss).map((item) => ({ file, line: index + 1, ...item })),
  );
}

export function findViolations(literals: Literal[]): Literal[] {
  return literals.filter((item) => item.allowed === "");
}
