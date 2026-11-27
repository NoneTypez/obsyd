import type { RunRow, RunState } from "../runs-service";
import { rng } from "./project-progress-demo";

// The runs of the reference, as prototype/data.js builds them (`ACTIVE`, `HIST`, `HIST_LONG`, `HIST_MANY`;
// `runs-demo.test.ts` runs the prototype and compares). Times have no zone, so the screen shows the reference's
// dates on any machine; money is cents. The prototype counts no targets: a demo run has one per two actions
// (`runNew.perTarget`), so the reference run «Nebula L2 · claim» has the 50 of its toast.

export type DemoRunList = "normal" | "long" | "many";

type Hist = [string, string, string, string, number, number, number, number, string, number];

const HIST: Hist[] = [
  ["h1", "Orbit Bridge", "bridge", "limit", 33, 40, 150000, 150000, "2026-11-13T14:10:00", 214],
  ["h2", "Kite DEX", "swap", "done", 80, 80, 36400, 120000, "2026-11-13T09:05:00", 188],
  ["h3", "Prism Perps", "vote", "doneErr", 46, 52, 4100, 20000, "2026-11-12T20:30:00", 95],
  ["h4", "Nebula L2", "check", "done", 52, 52, 0, 10000, "2026-11-12T18:00:00", 26],
  ["h5", "Helix Lend", "daily", "done", 50, 50, 8800, 30000, "2026-11-12T08:00:00", 240],
  ["h6", "Aster Vault", "form", "failed", 9, 30, 2300, 20000, "2026-11-11T21:15:00", 43],
  ["h7", "Orbit Bridge", "bridge", "stopped", 18, 48, 52500, 150000, "2026-11-11T10:20:00", 120],
  ["h8", "Helix Lend", "daily", "done", 50, 50, 9200, 30000, "2026-11-11T08:00:00", 252],
  ["h9", "Lumen Staking", "claim", "done", 38, 38, 21400, 50000, "2026-11-09T12:40:00", 77],
];

/** prototype `ACTIVE`: id, project, plugin, done, total, spent, limit, minutes left, start. */
const ACTIVE: [string, string, string, number, number, number, number, number, string][] = [
  ["r1", "Nebula L2", "claim", 62, 100, 41200, 80000, 84, "2026-11-13T17:06:00"],
  ["r2", "Helix Lend", "daily", 38, 50, 9600, 30000, 310, "2026-11-13T19:50:00"],
];

const LONG_TAIL = " Cross-Chain Season 2 Retroactive Programme With A Very Long Name";
const NOW_MS = Date.UTC(2026, 10, 13, 21, 42);
const STATE: Record<string, RunState> = { doneErr: "doneErrors" };

const cents = (value: number) => ({ raw: String(value), decimals: 2 });

/** An ISO UTC moment written without its zone (the reference shows UTC). */
function zoneless(ms: number): string {
  return new Date(ms).toISOString().slice(0, 19);
}

function plus(start: string, minutes: number): string {
  return zoneless(Date.parse(`${start}Z`) + minutes * 60_000);
}

function histRow(h: Hist): RunRow {
  const [id, project, plugin, status, done, total, spent, limit, startedAt, minutes] = h;
  return {
    id,
    project,
    plugin,
    status: STATE[status] ?? (status as RunState),
    actions: { done, total },
    spent: cents(spent),
    limit: cents(limit),
    startedAt,
    finishedAt: plus(startedAt, minutes),
    deadline: null,
    targets: { total: Math.ceil(total / 2), failed: 0, stopped: 0 },
  };
}

/** The runs that go on; their deadline is `minutesLeft` (and half a minute) from `now`. */
export function demoActive(now: number): RunRow[] {
  return ACTIVE.map(([id, project, plugin, done, total, spent, limit, left, startedAt]) => ({
    id,
    project,
    plugin,
    status: "running",
    actions: { done, total },
    spent: cents(spent),
    limit: cents(limit),
    startedAt,
    finishedAt: null,
    deadline: new Date(now + left * 60_000 + 30_000).toISOString(),
    targets: { total: Math.ceil(total / 2), failed: 0, stopped: 0 },
  }));
}

const MANY_STATUS = ["done", "done", "done", "doneErr", "limit", "failed", "stopped"];
const MANY_NAMES = [
  "Nebula L2",
  "Helix Lend",
  "Orbit Bridge",
  "Kite DEX",
  "Prism Perps",
  "Aster Vault",
  "Lumen Staking",
];
const MANY_PLUGINS = ["claim", "daily", "bridge", "swap", "vote", "form", "check"];

/** prototype `HIST_MANY`: 200 generated runs, one every seven hours back from the reference «now». */
function many(): Hist[] {
  return Array.from({ length: 200 }, (_, i): Hist => {
    const r = rng(1900 + i);
    const st = MANY_STATUS[i % 7] ?? "done";
    const total = 20 + Math.floor(r() * 90);
    const done = st === "done" ? total : Math.floor(total * (0.2 + r() * 0.7));
    const lim = (100 + Math.round(r() * 20) * 50) * 100;
    const spent = st === "limit" ? lim : Math.round(lim * (0.1 + r() * 0.7));
    const start = zoneless(NOW_MS - (6 + i * 7) * 3_600_000);
    const minutes = 20 + Math.floor(r() * 300);
    const name = MANY_NAMES[i % 7] ?? "";
    const plugin = MANY_PLUGINS[(i * 3) % 7] ?? "";
    return [`hm${i}`, name, plugin, st, done, total, spent, lim, start, minutes];
  });
}

/** The history of a reference list. */
export function demoHistory(list: DemoRunList): RunRow[] {
  if (list === "many") return many().map(histRow);
  if (list === "long") {
    return HIST.slice(0, 5).map((h, i) => {
      const row = histRow(h);
      return i % 2 ? row : { ...row, project: row.project + LONG_TAIL };
    });
  }
  return HIST.map(histRow);
}
