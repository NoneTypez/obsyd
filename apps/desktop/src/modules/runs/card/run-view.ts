import type { UsdAmount } from "../../../core/bindings";
import type { Lang } from "../../../core/i18n/lang";
import { usdSortKey } from "../../../core/money";
import type {
  ItemState,
  RunDetail,
  RunLogLine,
  RunState,
  RunTargetRow,
} from "../../../core/runs-service";
import type { IconName } from "../../../ui/Icon";
import { usdShort } from "../runs-view";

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
export function logText(line: RunLogLine, t: Translate, lang: Lang): string {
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
