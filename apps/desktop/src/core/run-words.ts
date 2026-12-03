import type { UsdAmount } from "./bindings";
import { formatUsdRaw } from "./format";
import type { Lang } from "./i18n/lang";
import { usdSortKey } from "./money";
import type { LogVar, RunRow } from "./runs-service";

// The words of a line of a run's log, shared by the run card (RN04) and the journal (L01): money in the
// reference's dollars, an error word in the catalog's words.

/** Dollars as the reference shows them («$412»), with cents only when the amount has them («$0.37»). */
export function usdShort(lang: Lang, usd: UsdAmount): string {
  const value = BigInt(usd.raw);
  const unit = usd.decimals > 2 ? 10n ** BigInt(usd.decimals - 2) : 1n;
  const cents =
    usd.decimals > 2 ? (value + unit / 2n) / unit : value * 10n ** BigInt(2 - usd.decimals);
  const fraction = cents % 100n === 0n ? 0 : 2;
  return formatUsdRaw(lang, usd.raw, usd.decimals, {
    minimumFractionDigits: fraction,
    maximumFractionDigits: fraction,
  });
}

// The words of the catalog (`rn.err.*`); a node that went silent reads as the RPC node.
const ERRORS: Record<string, string> = {
  rpc: "rn.err.rpc",
  gas: "rn.err.gas",
  captcha: "rn.err.captcha",
  nonce: "rn.err.nonce",
  eligible: "rn.err.eligible",
  proxy: "rn.err.proxy",
  long: "rn.err.long",
  network: "rn.err.rpc",
  timeout: "rn.err.rpc",
  unreachable: "rn.err.rpc",
  dropped: "rn.err.rpc",
};

/** The catalog key of an error word; none for a word the catalog has no words for. */
export function errorKey(word: string | null): string | null {
  return word ? (ERRORS[word] ?? null) : null;
}

/** What a line of a log says: its catalog event, its values and the name of its target. */
export interface EventWords {
  event: string;
  vars: LogVar[];
  target: string | null;
}

/** Exact decimal dollars as the core writes them in a line (`412.5`). */
export function usdOfText(text: string): UsdAmount {
  const [whole = "0", fraction = ""] = text.split(".");
  const raw = `${whole}${fraction}`.replace(/^0+(?=\d)/, "");
  return { raw, decimals: fraction.length };
}

const MONEY = new Set(["limit", "spent", "max"]);

type Translate = (key: string, vars?: Record<string, string | number>) => string;

/** A line of the live log in the catalog's words (`rn.ev.*`): money in dollars, an error word in its words, the
 * target's name as `{profile}`. `limitReached` names the spend limit by its amount. */
export function logText(line: EventWords, t: Translate, lang: Lang): string {
  const vars: Record<string, string> = {};
  for (const { name, value } of line.vars) {
    if (line.event === "limitReached" && name === "limit") continue;
    if (MONEY.has(name)) vars[name === "max" ? "limit" : name] = usdShort(lang, usdOfText(value));
    else if (name === "err") {
      const key = errorKey(value);
      vars.err = key ? t(key) : "";
    } else vars[name] = value;
  }
  if (line.target !== null) vars.profile = line.target;
  return t(`rn.ev.${line.event}`, vars).trim();
}

// The words of a run that goes on, shared by the runs list (RN02) and the dashboard's current work (B04).

const MINUTE = 60_000;

/** «Project · plugin»; a deleted plugin reads `none`. */
export function runName(row: RunRow, none: string): string {
  return `${row.project} · ${row.plugin ?? none}`;
}

/** The whole minutes left to the deadline (none past it); none without a deadline. */
export function minutesLeft(row: RunRow, now: number): number | null {
  if (!row.deadline) return null;
  return Math.max(0, Math.floor((Date.parse(row.deadline) - now) / MINUTE));
}

/** The spend against the limit in whole percent, half up, at most 100 (none without a limit). */
export function spentPercent(row: RunRow): number {
  const spent = usdSortKey(row.spent);
  const limit = usdSortKey(row.limit);
  if (spent === null || limit === null || limit <= 0n) return 0;
  const percent = Number((spent * 200n + limit) / (limit * 2n));
  return Math.min(percent, 100);
}
