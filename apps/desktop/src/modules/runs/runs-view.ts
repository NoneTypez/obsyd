import type { UsdAmount } from "../../core/bindings";
import { formatUsdRaw } from "../../core/format";
import type { Lang } from "../../core/i18n/lang";
import { usdSortKey } from "../../core/money";
import { GOING, type RunRow, type RunState } from "../../core/runs-service";
import type { IconName } from "../../ui/Icon";
import type { PillKind } from "../../ui/Pill";

export type RunFilter = "all" | "done" | "stopped" | "failed";
export const RUN_FILTERS: readonly RunFilter[] = ["all", "done", "stopped", "failed"];

// prototype runs.js `GROUP`; a run cut short by a restart (`interrupted`) reads as failed (ADR 0086).
const GROUP: Record<Exclude<RunFilter, "all">, readonly RunState[]> = {
  done: ["done", "doneErrors"],
  stopped: ["stopped", "limit"],
  failed: ["failed", "interrupted"],
};

/** The runs that go on (running, paused) and the history, each in the core's order (newest first). */
export function splitRuns(rows: RunRow[]): { active: RunRow[]; history: RunRow[] } {
  return {
    active: rows.filter((row) => GOING.includes(row.status)),
    history: rows.filter((row) => !GOING.includes(row.status)),
  };
}

/** «Project · plugin»; a deleted plugin reads `none`. */
export function runName(row: RunRow, none: string): string {
  return `${row.project} · ${row.plugin ?? none}`;
}

/** The history of a status group whose name holds the query (any case, spaces around ignored). */
export function filterHistory(rows: RunRow[], filter: RunFilter, query: string): RunRow[] {
  const wanted = query.trim().toLowerCase();
  return rows.filter(
    (row) =>
      (filter === "all" || GROUP[filter].includes(row.status)) &&
      (!wanted || runName(row, "").toLowerCase().includes(wanted)),
  );
}

const MINUTE = 60_000;

/** The whole minutes from the start to the end; none while the run has not ended. */
export function durationMinutes(row: RunRow): number | null {
  if (!row.finishedAt) return null;
  return Math.round((Date.parse(row.finishedAt) - Date.parse(row.startedAt)) / MINUTE);
}

/** The whole minutes left to the deadline (none past it); none without a deadline. */
export function minutesLeft(row: RunRow, now: number): number | null {
  if (!row.deadline) return null;
  return Math.max(0, Math.floor((Date.parse(row.deadline) - now) / MINUTE));
}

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

/** The spend against the limit in whole percent, half up, at most 100 (none without a limit). */
export function spentPercent(row: RunRow): number {
  const spent = usdSortKey(row.spent);
  const limit = usdSortKey(row.limit);
  if (spent === null || limit === null || limit <= 0n) return 0;
  const percent = Number((spent * 200n + limit) / (limit * 2n));
  return Math.min(percent, 100);
}

// prototype runs.js `RUN`: the word and the icon always come with the colour.
const PILL: Record<RunState, { kind?: PillKind; icon: IconName; key: string }> = {
  running: { kind: "run", icon: "refresh", key: "rn.status.running" },
  paused: { icon: "pause", key: "rn.status.paused" },
  stopped: { icon: "stop", key: "rn.status.stopped" },
  limit: { kind: "stopped", icon: "alert", key: "rn.status.limit" },
  done: { kind: "done", icon: "check", key: "rn.status.done" },
  doneErrors: { kind: "stopped", icon: "alert", key: "rn.status.doneErr" },
  failed: { kind: "failed", icon: "alert", key: "rn.status.failed" },
  interrupted: { kind: "failed", icon: "alert", key: "rn.status.failed" },
};

export function statusPill(status: RunState): { kind?: PillKind; icon: IconName; key: string } {
  return PILL[status];
}
