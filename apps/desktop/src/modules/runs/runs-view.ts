import { minutesLeft, runName, spentPercent, usdShort } from "../../core/run-words";
import { GOING, type RunRow, type RunState } from "../../core/runs-service";
import type { IconName } from "../../ui/Icon";
import type { PillKind } from "../../ui/Pill";

export { minutesLeft, runName, spentPercent, usdShort };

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
