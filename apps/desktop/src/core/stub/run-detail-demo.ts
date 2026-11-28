import type { ItemState, RunDetail, RunLogLine, RunState, RunTargetRow } from "../runs-service";
import { rng } from "./project-progress-demo";
import { demoEvents } from "./run-log-demo";

// The run card of the reference, as prototype/data.js builds it (`RUN_SCEN`, `runItems`, `runDetail`;
// `run-detail-demo.test.ts` runs the prototype and compares). Money is cents; a target has two steps.

export const DEMO_RUN_STATES = [
  "running",
  "paused",
  "stopped-user",
  "stopped-limit",
  "done",
  "done-errors",
  "failed",
  "long",
  "many",
] as const;
export type DemoRunState = (typeof DEMO_RUN_STATES)[number];

export interface Scenario {
  done: number;
  failed: number;
  running: number;
  queued: number;
  stopped: number;
  retried: number;
  spent: number;
  elapsed: number;
  status: RunState;
}

const sc = (n: number[], status: RunState): Scenario => {
  const [
    done = 0,
    failed = 0,
    running = 0,
    queued = 0,
    stopped = 0,
    retried = 0,
    spent = 0,
    elapsed = 0,
  ] = n;
  return { done, failed, running, queued, stopped, retried, spent, elapsed, status };
};

const SCENARIOS: Record<string, Scenario> = {
  running: sc([29, 3, 1, 17, 0, 2, 41200, 276], "running"),
  paused: sc([29, 3, 0, 18, 0, 2, 41200, 276], "paused"),
  "stopped-user": sc([29, 3, 0, 0, 18, 2, 41200, 276], "stopped"),
  "stopped-limit": sc([36, 4, 0, 0, 10, 3, 80000, 318], "limit"),
  done: sc([50, 0, 0, 0, 0, 3, 61300, 331], "done"),
  "done-errors": sc([44, 6, 0, 0, 0, 3, 58700, 347], "doneErrors"),
  failed: sc([17, 1, 0, 0, 32, 1, 20100, 143], "failed"),
};
const MANY = sc([301, 12, 4, 163, 0, 20, 168400, 276], "running");
const ERRS = ["rpc", "gas", "captcha", "nonce", "eligible", "proxy"];
const LONG_NAME =
  " — Nebula Layer-2 retroactive claim profile, first wave, EU region, second device";
const STEPS = 2;
const LIMITS = { maxCents: 80000, maxActions: 150, hours: 6 };
const MANY_LIMITS = { maxCents: 300000, maxActions: 1200, hours: 6 };

export function scenarioOf(state: DemoRunState): Scenario {
  return state === "many" ? MANY : (SCENARIOS[state] ?? (SCENARIOS.running as Scenario));
}

function names(n: number, long: boolean): string[] {
  return Array.from({ length: n }, (_, i) => {
    const base = `Farm ${String(i + 1).padStart(3, "0")}`;
    return long && i % 7 === 0 ? base + LONG_NAME : base;
  });
}

/** prototype `runItems`: finished first (failures scattered), then in flight, then waiting. */
function items(total: number, c: Scenario, long: boolean): RunTargetRow[] {
  const name = names(total, long);
  const r = rng(900 + total);
  const failedAt = new Set<number>();
  while (failedAt.size < c.failed) failedAt.add(Math.floor(r() * (c.done + c.failed)));
  const out: RunTargetRow[] = [];
  const push = (status: ItemState, stepsDone: number, attempts: number, error: string | null) =>
    out.push({
      id: `i${out.length}`,
      name: name[out.length] ?? "",
      status,
      stepsDone,
      attempts,
      error,
    });
  let failLeft = c.failed;
  let retried = 0;
  for (let i = 0; i < c.done + c.failed; i++) {
    if (failedAt.has(i)) {
      push("failed", 1, 4, ERRS[failLeft % ERRS.length] ?? "rpc");
      failLeft--;
      continue;
    }
    const retry = retried < c.retried && i % 9 === 4;
    if (retry) retried++;
    push("done", 2, retry ? 3 : 2, null);
  }
  for (let q = 0; q < c.running; q++) push("running", 1, 1, null);
  for (let q = 0; q < c.queued; q++) push("queued", 0, 0, null);
  for (let q = 0; q < c.stopped; q++) push("stopped", 0, 0, null);
  if (long) for (const it of out) if (it.status === "failed") it.error = "long";
  return out;
}

const RANK: Partial<Record<ItemState, number>> = { running: 0, failed: 1 };

/** The prototype's order of the card: in flight, failed, then the rest as they were. */
export function demoTargets(state: DemoRunState): RunTargetRow[] {
  const c = scenarioOf(state);
  const list = items(state === "many" ? 480 : 50, c, state === "long");
  return list
    .map((x, i) => ({ x, i }))
    .sort((a, b) => (RANK[a.x.status] ?? 2) - (RANK[b.x.status] ?? 2) || a.i - b.i)
    .map((o) => o.x);
}

const iso = (ms: number) => new Date(ms).toISOString();

/** The card of a reference state; `now` is the reference's «now» (the end of an ended run). */
export function demoRunDetail(state: DemoRunState, now: number): RunDetail {
  const c = scenarioOf(state);
  const limits = state === "many" ? MANY_LIMITS : LIMITS;
  const targets = demoTargets(state);
  const approved = now - c.elapsed * 60_000;
  const ended = !["running", "paused"].includes(c.status);
  return {
    id: "r1",
    project:
      state === "long" ? "Nebula Layer-2 Mainnet Season 2 Retroactive Claim Campaign" : "Nebula L2",
    plugin: "claim",
    status: c.status,
    stopReason: state === "stopped-limit" ? "spend" : null,
    spent: { raw: String(c.spent), decimals: 2 },
    limit: { raw: String(limits.maxCents), decimals: 2 },
    actions: {
      done: targets.reduce((sum, t) => sum + t.attempts, 0),
      total: limits.maxActions,
    },
    approvedAt: iso(approved),
    deadline: iso(approved + limits.hours * 3_600_000),
    finishedAt: ended ? iso(now) : null,
    retryOf: null,
    steps: STEPS,
    targets,
  };
}

/** The live log of a reference state. */
export function demoRunLog(state: DemoRunState): RunLogLine[] {
  const c = scenarioOf(state);
  const limits = state === "many" ? MANY_LIMITS : LIMITS;
  return demoEvents(state, c, demoTargets(state), limits);
}
