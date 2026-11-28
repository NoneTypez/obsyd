import type { LogLevel, RunLogLine, RunTargetRow } from "../runs-service";
import type { DemoRunState, Scenario } from "./run-detail-demo";

// The live log of the reference run card, as prototype/data.js writes it (`runEvents`), in the core's words: an
// event of the catalog (`rn.ev.*`), its values as the core writes them (dollars as decimal text, the spend limit
// named) and the target's name. Times have no zone, so the screen shows the reference's times on any machine.

const NOW_MS = Date.UTC(2026, 10, 13, 21, 42);

interface Limits {
  maxCents: number;
  maxActions: number;
  hours: number;
}

/** Cents as the decimal dollars the core writes (`412.5`, `800`). */
function dollars(cents: number): string {
  const whole = Math.floor(cents / 100);
  const rest = cents % 100;
  if (rest === 0) return String(whole);
  return `${whole}.${String(rest).padStart(2, "0").replace(/0$/, "")}`;
}

type Vars = Record<string, string>;

/** The events of a state, oldest first. */
export function demoEvents(
  state: DemoRunState,
  sc: Scenario,
  items: RunTargetRow[],
  lim: Limits,
): RunLogLine[] {
  const lines: RunLogLine[] = [];
  const add = (min: number, level: LogLevel, step: string, event: string, vars: Vars = {}) => {
    const target = vars.profile ?? null;
    const rest = Object.entries(vars).filter(([name]) => name !== "profile");
    const at = new Date(NOW_MS - min * 60_000).toISOString().slice(0, -1);
    lines.push({
      seq: 0,
      at,
      level,
      step,
      event,
      vars: rest.map(([name, value]) => ({ name, value })),
      target,
    });
  };
  const nm = (x: RunTargetRow | undefined) => (x?.name ?? "").slice(0, 8);
  const failed = items.filter((x) => x.status === "failed");
  const retried = items.filter((x) => x.attempts === 3);
  const done = items.filter((x) => x.status === "done");
  const first = items[0];
  const rt = retried[0] ?? items[4];
  const f0 = failed[0] ?? items[1];
  const f1 = failed[failed.length - 1] ?? items[2];
  const last = done[done.length - 1] ?? first;
  const cur =
    items.find((x) => x.status === "running") ??
    items[Math.min(sc.done + sc.failed, items.length - 1)];
  const e = sc.elapsed;
  const early = (fr: number) => e * (1 - fr);
  add(e, "info", "run", "start", {
    limit: dollars(lim.maxCents),
    actions: String(lim.maxActions),
    hours: String(lim.hours),
  });
  add(early(0.03), "info", "check", "itemDone", { profile: nm(first) });
  add(early(0.04), "info", "claim", "itemDone", { profile: nm(first) });
  add(early(0.3), "warn", "claim", "retry", { profile: nm(rt), n: "2", err: "rpc" });
  add(early(0.32), "info", "claim", "itemDone", { profile: nm(rt) });
  add(early(0.55), "error", "claim", "failedItem", { profile: nm(f0), err: f0?.error || "nonce" });
  ending(state, { add, nm, items, failed, f0, f1, last, cur, sc, lim });
  return lines
    .map((line, i) => ({ line, i }))
    .sort((a, b) => (a.line.at < b.line.at ? -1 : a.line.at > b.line.at ? 1 : a.i - b.i))
    .map(({ line }, seq) => ({ ...line, seq: seq + 1 }));
}

interface Ctx {
  add: (min: number, level: LogLevel, step: string, event: string, vars?: Vars) => void;
  nm: (x: RunTargetRow | undefined) => string;
  items: RunTargetRow[];
  failed: RunTargetRow[];
  f0: RunTargetRow | undefined;
  f1: RunTargetRow | undefined;
  last: RunTargetRow | undefined;
  cur: RunTargetRow | undefined;
  sc: Scenario;
  lim: Limits;
}

/** The lines of each state after the common beginning (prototype `runEvents`, its `if` chain). */
function ending(state: DemoRunState, c: Ctx) {
  const { add, nm, f1 } = c;
  if (state === "paused") {
    add(14, "info", "run", "pause");
    add(11, "info", "run", "resume");
    add(7, "info", "run", "pause");
  } else if (state === "stopped-user") {
    add(14, "warn", "claim", "retry", { profile: nm(f1), n: "2", err: "gas" });
    add(9, "error", "claim", "failedItem", { profile: nm(f1), err: f1?.error || "captcha" });
    add(3, "info", "run", "userStop");
  } else if (state === "stopped-limit") {
    add(22, "warn", "limit", "nearLimit", {
      spent: dollars(76000),
      limit: dollars(c.lim.maxCents),
    });
    add(9, "error", "claim", "failedItem", { profile: nm(f1), err: f1?.error || "gas" });
    const spend = dollars(c.lim.maxCents);
    add(4, "error", "limit", "limitReached", { limit: "spend", spent: spend, max: spend });
    add(4, "info", "run", "limitStop");
  } else if (state === "done") {
    add(40, "info", "claim", "itemDone", { profile: nm(c.items[44]) });
    add(18, "info", "check", "itemDone", { profile: nm(c.items[48]) });
    add(6, "info", "claim", "itemDone", { profile: nm(c.last) });
    add(2, "info", "run", "done");
  } else if (state === "done-errors") {
    add(40, "error", "claim", "failedItem", { profile: nm(f1), err: f1?.error || "eligible" });
    const other = c.failed[c.failed.length - 2] ?? c.f0;
    add(18, "error", "claim", "failedItem", { profile: nm(other), err: "proxy" });
    add(6, "info", "claim", "itemDone", { profile: nm(c.last) });
    add(2, "warn", "run", "doneErrors", { n: String(c.sc.failed) });
  } else if (state === "failed") {
    add(30, "warn", "claim", "retry", { profile: nm(f1), n: "2", err: "rpc" });
    add(12, "error", "claim", "failedItem", { profile: nm(f1), err: f1?.error || "rpc" });
    add(4, "error", "run", "crash", { plugin: "claim" });
  } else {
    add(26, "info", "claim", "itemDone", { profile: nm(c.last) });
    add(19, "warn", "claim", "retry", { profile: nm(c.cur), n: "2", err: "gas" });
    add(13, "info", "check", "itemDone", { profile: nm(c.cur) });
    add(8, "info", "claim", "itemDone", { profile: nm(c.cur) });
    add(3, "info", "check", "itemStart", { profile: nm(c.cur) });
  }
}
