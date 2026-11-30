import type { LogLevel, LogLine, LogRunRef } from "../log-service";
import type { LogVar, RunLogLine } from "../runs-service";
import { rng } from "./project-progress-demo";
import { demoRunLog, demoTargets } from "./run-detail-demo";

// The journal of the reference, as prototype/data.js builds it (module 8: `fromDetail`, `LG_HIST`, the tile events
// of `D.log`, `lgFiller`), in the core's words: catalog events, values as the core writes them (dollars as decimal
// text, the spend limit named), the target's name. Times have no zone, so the screen shows the reference's times on
// any machine. `log-demo.test.ts` runs the prototype and compares.

const SEEN = "2026-11-13T19:30:00";
/** The lines the reference says the «many» journal has, and the window it draws of them. */
export const LOG_MANY_TOTAL = 10482;
const LOG_WINDOW = 400;
const RUN_ERRS = ["rpc", "gas", "captcha", "nonce", "eligible", "proxy"];

/** A journal line with the prototype's id, for the order of equal times. */
interface Demo extends LogLine {
  id: string;
}

const runRef = (id: string, label: string): LogRunRef => {
  const [project = label, plugin = null] = label.split(" · ");
  return { id, project, plugin };
};

/** Cents as the decimal dollars the core writes (`412.5`, `800`). */
function dollars(cents: number): string {
  const rest = cents % 100;
  if (rest === 0) return String(Math.floor(cents / 100));
  return `${Math.floor(cents / 100)}.${String(rest).padStart(2, "0").replace(/0$/, "")}`;
}

const plus = (at: string, minutes: number) =>
  new Date(Date.parse(`${at}Z`) + minutes * 60_000).toISOString().slice(0, -1);

type Vars = Record<string, string | number>;

/** The prototype's values in the core's form: money in dollars, a limit line naming the spend, the profile apart. */
function varsOf(event: string, vars: Vars): { vars: LogVar[]; target: string | null } {
  const out: LogVar[] = [];
  for (const [name, value] of Object.entries(vars)) {
    if (name === "profile") continue;
    const money = (name === "limit" || name === "spent") && typeof value === "number";
    out.push({ name, value: money ? dollars(value) : String(value) });
  }
  if (event === "limitReached") {
    const limit = out.find((v) => v.name === "limit")?.value ?? "";
    const spent = out.find((v) => v.name === "spent")?.value ?? "";
    return {
      vars: [
        { name: "limit", value: "spend" },
        { name: "spent", value: spent },
        { name: "max", value: limit },
      ],
      target: null,
    };
  }
  return { vars: out, target: typeof vars.profile === "string" ? vars.profile : null };
}

function line(
  id: string,
  at: string,
  level: LogLevel,
  run: LogRunRef | null,
  rest: { step: string; event: string; vars: Vars; data?: boolean; attempt?: number },
): Demo {
  const { vars, target } = rest.data
    ? {
        vars: Object.entries(rest.vars).map(([name, value]) => ({ name, value: String(value) })),
        target: null,
      }
    : varsOf(rest.event, rest.vars);
  return {
    id,
    seq: 0,
    at,
    level,
    source: rest.data ? "data" : "run",
    run,
    step: rest.step,
    event: rest.event,
    vars,
    target,
    attempt: rest.attempt || null,
    unread: level === "error" && at > SEEN,
  };
}

type Row = [number, LogLevel, string, string, Vars?, number?];

/** Hand-written timelines of the history: minutes after the start, level, step, event, values, attempt. */
const HIST: [string, string, string, Row[]][] = [
  [
    "r2",
    "Helix Lend · daily",
    "2026-11-13T19:50:00",
    [
      [0, "info", "run", "start", { limit: 30000, actions: 100, hours: 6 }],
      [6, "info", "daily", "itemDone", { profile: "Farm 003" }, 1],
      [21, "info", "daily", "itemDone", { profile: "Farm 008" }, 1],
      [44, "warn", "daily", "retry", { profile: "Farm 011", n: "2", err: "gas" }, 2],
      [47, "info", "daily", "itemDone", { profile: "Farm 011" }, 2],
      [78, "info", "daily", "itemDone", { profile: "Farm 029" }, 1],
      [101, "info", "daily", "itemStart", { profile: "Farm 038" }, 1],
    ],
  ],
  [
    "h1",
    "Orbit Bridge · bridge",
    "2026-11-13T14:10:00",
    [
      [0, "info", "run", "start", { limit: 150000, actions: 120, hours: 6 }],
      [20, "info", "bridge", "itemDone", { profile: "Farm 004" }, 1],
      [70, "warn", "bridge", "retry", { profile: "Farm 017", n: "2", err: "rpc" }, 2],
      [112, "error", "bridge", "failedItem", { profile: "Farm 017", err: "gas" }, 4],
      [172, "warn", "limit", "nearLimit", { spent: 142000, limit: 150000 }],
      [214, "error", "limit", "limitReached", { spent: 150000, limit: 150000 }],
      [214, "info", "run", "limitStop"],
    ],
  ],
  [
    "h2",
    "Kite DEX · swap",
    "2026-11-13T09:05:00",
    [
      [0, "info", "run", "start", { limit: 120000, actions: 160, hours: 6 }],
      [40, "info", "swap", "itemDone", { profile: "Farm 012" }, 1],
      [95, "warn", "swap", "retry", { profile: "Farm 022", n: "2", err: "proxy" }, 2],
      [150, "info", "swap", "itemDone", { profile: "Farm 031" }, 1],
      [188, "info", "run", "done"],
    ],
  ],
  [
    "h6",
    "Aster Vault · form",
    "2026-11-11T21:15:00",
    [
      [0, "info", "run", "start", { limit: 20000, actions: 60, hours: 3 }],
      [9, "info", "form", "itemDone", { profile: "Farm 006" }, 1],
      [21, "error", "form", "failedItem", { profile: "Farm 040", err: "captcha" }, 4],
      [43, "error", "run", "crash", { plugin: "form" }],
    ],
  ],
];

function history(): Demo[] {
  return HIST.flatMap(([id, label, start, rows]) =>
    rows.map(([min, level, step, event, vars, attempt], i) =>
      line(`${id}-${i}`, plus(start, min), level, runRef(id, label), {
        step,
        event,
        vars: vars ?? {},
        ...(attempt ? { attempt } : {}),
      }),
    ),
  );
}

/** The run that goes on (r1) as the run card writes its log. */
function current(state: "running" | "long"): Demo[] {
  const label =
    state === "long"
      ? "Nebula Layer-2 Mainnet Season 2 Retroactive Claim Campaign · claim"
      : "Nebula L2 · claim";
  // The attempt of a line is its target's on the card (the prototype's `fromDetail`).
  const targets = demoTargets(state);
  const attempts = (name: string | null) =>
    targets.find((t) => name !== null && t.name.slice(0, 8) === name)?.attempts || null;
  return demoRunLog(state).map((l: RunLogLine, i) => ({
    ...l,
    attempt: attempts(l.target),
    id: `r1-${i}`,
    source: "run",
    run: runRef("r1", label),
    unread: l.level === "error" && l.at > SEEN,
  }));
}

/** The tile events of the dashboard that are no run event: data sources, and two run lines in the tile's words. */
function tiles(): Demo[] {
  const r2 = runRef("r2", "Helix Lend · daily");
  const r1 = runRef("r1", "Nebula L2 · claim");
  return [
    line("t0", "2026-11-13T21:42:00.000", "error", null, {
      step: "",
      event: "rpc",
      vars: {},
      data: true,
    }),
    line("t1", "2026-11-13T21:31:00.000", "error", r2, {
      step: "sign",
      event: "sign",
      vars: {},
      data: true,
    }),
    line("t2", "2026-11-13T21:12:00.000", "info", r1, {
      step: "run",
      event: "run",
      vars: { done: 62, total: 100 },
      data: true,
    }),
    line("t3", "2026-11-13T19:58:00.000", "info", null, {
      step: "",
      event: "sync",
      vars: {},
      data: true,
    }),
    line("t4", "2026-11-13T17:05:00.000", "warn", null, {
      step: "",
      event: "rpc",
      vars: {},
      data: true,
    }),
  ];
}

/** Newest first, then by id as the prototype's `lgSort`. */
function newestFirst(lines: Demo[]): Demo[] {
  return lines.sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : x.id < y.id ? 1 : -1));
}

type Hm = [string, string, string];

/** One of a non-empty list by a draw in [0, 1). */
function pick<T>(list: readonly [T, ...T[]], draw: number): T {
  return list[Math.floor(draw * list.length)] ?? list[0];
}

function filler(base: Demo[], n: number): Demo[] {
  const r = rng(8800);
  const oldest = base[base.length - 1]?.at ?? SEEN;
  const runs: [Hm, ...Hm[]] = [
    ["hm1", "Helix Lend · daily", "daily"],
    ["hm2", "Orbit Bridge · bridge", "bridge"],
    ["hm3", "Nebula L2 · claim", "claim"],
    ["hm4", "Kite DEX · swap", "swap"],
    ["hm5", "Prism Perps · vote", "vote"],
  ];
  return Array.from({ length: n }, (_, i) => {
    const q = r();
    const [id, label, step] = pick(runs, r());
    const level: LogLevel = q < 0.8 ? "info" : q < 0.93 ? "warn" : "error";
    const profile = `Farm ${String(1 + Math.floor(r() * 52)).padStart(3, "0")}`;
    const event =
      level === "info"
        ? q < 0.4
          ? "itemDone"
          : "itemStart"
        : level === "warn"
          ? "retry"
          : "failedItem";
    const err = RUN_ERRS[Math.floor(r() * RUN_ERRS.length)] ?? "rpc";
    const at = plus(oldest, -(i + 1) * 7);
    return {
      ...line(`m${i}`, at, level, runRef(id, label), {
        step,
        event,
        vars: { profile, n: "2", err },
        attempt: level === "info" ? 1 : level === "warn" ? 2 : 4,
      }),
      unread: false,
    };
  });
}

export type LogSize = "normal" | "long" | "many";

function demoLines(size: LogSize): Demo[] {
  const base = newestFirst([
    ...current(size === "long" ? "long" : "running"),
    ...history(),
    ...tiles(),
  ]);
  return size === "many" ? [...base, ...filler(base, LOG_WINDOW - base.length)] : base;
}

/** The journal of a state, newest first, each line numbered by its place (the newest has the highest). */
export function demoLog(size: LogSize): LogLine[] {
  const all = demoLines(size);
  return all.map(({ id: _, ...rest }, i) => ({ ...rest, seq: all.length - i }));
}

/** The place of the line the prototype calls `id` (`r1-5`, `t0`), as `demoLog` numbers it. */
export function demoLogSeq(size: LogSize, id: string): number | null {
  const all = demoLines(size);
  const at = all.findIndex((line) => line.id === id);
  return at < 0 ? null : all.length - at;
}

/** The runs the reference's filter offers. */
export const DEMO_LOG_RUNS = ["r1", "r2", "h1", "h2", "h6"];
