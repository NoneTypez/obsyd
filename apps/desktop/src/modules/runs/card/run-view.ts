import type { UsdAmount } from "../../../core/bindings";
import { usdSortKey } from "../../../core/money";
import { errorKey, logText, usdOfText } from "../../../core/run-words";
import type { ItemState, RunDetail, RunState, RunTargetRow } from "../../../core/runs-service";
import type { IconName } from "../../../ui/Icon";

export { errorKey, logText, usdOfText };

const MINUTE = 60_000;

export type Counts = Record<ItemState, number>;

/** How many targets are in each status. */
export function countsOf(targets: RunTargetRow[]): Counts {
  const counts: Counts = { done: 0, failed: 0, running: 0, queued: 0, stopped: 0 };
  for (const target of targets) counts[target.status] += 1;
  return counts;
}

const RANK: Partial<Record<ItemState, number>> = { running: 0, failed: 1 };

/** The order of the reference: the targets in flight, the failed ones, then the rest as the core gave them. */
export function orderTargets(targets: RunTargetRow[]): RunTargetRow[] {
  return targets
    .map((row, at) => ({ row, at }))
    .sort((a, b) => (RANK[a.row.status] ?? 2) - (RANK[b.row.status] ?? 2) || a.at - b.at)
    .map(({ row }) => row);
}

/** One limit's meter: what is used of what is allowed, whole percent (at most 100), and whether it is reached. */
export interface LimitMeter {
  value: number | bigint;
  limit: number | bigint;
  percent: number;
  full: boolean;
}

function meter(value: number, limit: number): LimitMeter {
  const percent = limit > 0 ? Math.round((value / limit) * 100) : 0;
  return { value, limit, percent: Math.min(percent, 100), full: percent >= 100 };
}

function moneyMeter(spent: UsdAmount, limit: UsdAmount): LimitMeter {
  const used = usdSortKey(spent) ?? 0n;
  const allowed = usdSortKey(limit) ?? 0n;
  const percent = allowed > 0n ? Number((used * 200n + allowed) / (allowed * 2n)) : 0;
  return { value: used, limit: allowed, percent: Math.min(percent, 100), full: percent >= 100 };
}

/** Minutes from the permit to the end (or now) and the minutes the run was given. */
export function minutesOf(detail: RunDetail, now: number): { used: number; given: number } {
  const start = Date.parse(detail.approvedAt);
  const end = detail.finishedAt ? Date.parse(detail.finishedAt) : now;
  return {
    used: Math.max(0, Math.floor((end - start) / MINUTE)),
    given: Math.round((Date.parse(detail.deadline) - start) / MINUTE),
  };
}

/** The three meters of the card: spent, actions with retries, time. */
export function limitsOf(detail: RunDetail, now: number): [LimitMeter, LimitMeter, LimitMeter] {
  const time = minutesOf(detail, now);
  return [
    moneyMeter(detail.spent, detail.limit),
    meter(detail.actions.done, detail.actions.total ?? 0),
    meter(time.used, time.given),
  ];
}

/** «Actions done»: the steps the targets finished against every step of every target. */
export function plannedOf(detail: RunDetail): { done: number; total: number } {
  return {
    done: detail.targets.reduce((sum, target) => sum + target.stepsDone, 0),
    total: detail.targets.length * detail.steps,
  };
}

export interface BannerView {
  key: string;
  icon: IconName;
  tone?: "ok" | "bad";
  plural?: number;
}

/** The banner of the card above the counts (prototype runs.js `banner`). */
export function bannerOf(detail: RunDetail): BannerView | null {
  const counts = countsOf(detail.targets);
  switch (detail.status) {
    case "paused":
      return { key: "rn.b.paused", icon: "pause" };
    case "stopped":
      return { key: "rn.b.stopped", icon: "stop" };
    case "limit":
      return detail.stopReason === "spend" || detail.stopReason === null
        ? { key: "rn.b.limit", icon: "alert", plural: counts.stopped }
        : { key: "rn.status.limit", icon: "alert" };
    case "done":
      return { key: "rn.b.done", icon: "check", tone: "ok" };
    case "doneErrors":
      return { key: "rn.b.doneErr", icon: "alert", plural: counts.failed };
    case "failed":
      return { key: "rn.b.failed", icon: "alert", tone: "bad", plural: counts.stopped };
    default:
      return null;
  }
}

export type ActionId = "pause" | "resume" | "retry" | "stop" | "log" | "new" | "again" | "rest";
export interface ActionView {
  id: ActionId;
  kind?: "primary" | "ghost" | "danger";
}

const LOG: ActionView = { id: "log", kind: "ghost" };

/** The buttons of the head (prototype runs.js `runActions`): after a stop the rest is the main action, after a
 * crash the failed targets are. */
export function actionsOf(status: RunState): ActionView[] {
  switch (status) {
    case "running":
      return [{ id: "pause" }, { id: "retry", kind: "ghost" }, { id: "stop", kind: "danger" }];
    case "paused":
      return [
        { id: "resume", kind: "primary" },
        { id: "retry", kind: "ghost" },
        { id: "stop", kind: "danger" },
      ];
    case "done":
      return [LOG, { id: "new", kind: "primary" }];
    case "doneErrors":
      return [LOG, { id: "again", kind: "primary" }];
    case "failed":
    case "interrupted":
      return [LOG, { id: "rest" }, { id: "again", kind: "primary" }];
    default:
      return [LOG, { id: "again" }, { id: "rest", kind: "primary" }];
  }
}
