import type { SourceDetail } from "../../../core/settings-service";

export interface LimitView {
  used: number;
  limit: number;
  /** The share of the minute used; a silent source shows its minute full. */
  percent: number;
}

/** A row of the data sources tab as the prototype's `srcRow` draws it; texts are catalog keys. */
export interface RowView {
  state: "ok" | "fail" | "unchecked";
  label: string;
  reason: string | null;
  replyMs: number | null;
  lastOk: string | null;
  limit: LimitView | null;
}

/** A source never answered nor asked (an exchange not connected): no state, no times. */
const unchecked = (row: SourceDetail) => !row.up && row.lastOk === null;

function limitOf(row: SourceDetail, full: boolean): LimitView | null {
  if (row.used === null || row.limit === null || row.limit === 0) return null;
  const percent = full ? 100 : Math.round((row.used / row.limit) * 100);
  return { used: row.used, limit: row.limit, percent };
}

/** One source: `offline` when nothing answers at all (the state of the indicator is «off»). */
export function rowView(row: SourceDetail, offline: boolean): RowView {
  const none = unchecked(row);
  const down = !none && !row.up;
  const label = none
    ? "st.status.unchecked"
    : offline
      ? "st.status.nonet"
      : down
        ? "st.status.fail"
        : "st.status.ok";
  const live = !offline && !none && row.up;
  return {
    state: offline || none ? "unchecked" : down ? "fail" : "ok",
    label,
    reason: !offline && down && row.reason !== null ? `st.src.reason.${row.reason}` : null,
    replyMs: live ? row.replyMs : null,
    lastOk: none ? null : row.lastOk,
    limit: live ? limitOf(row, false) : down && !offline ? limitOf(row, true) : null,
  };
}

/** «N of M responding» of a group: among the sources ever connected; none answers without a network. */
export function groupCount(rows: SourceDetail[], offline: boolean): { up: number; total: number } {
  const connected = rows.filter((row) => !unchecked(row));
  return { up: offline ? 0 : connected.filter((row) => row.up).length, total: connected.length };
}
