import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import {
  demoDashLog,
  demoDashProjects,
  demoPositions,
  demoStats,
  demoTodo,
} from "./dashboard-tiles-demo";
import { demoProjects } from "./projects-demo";

interface ProtoTodo {
  task: string;
  project: string;
  left: number;
  total: number;
}
interface ProtoProject {
  name: string;
  done: number;
  total: number;
  status: string;
}
interface ProtoPosition {
  pair: string;
  side: string;
  lev: number;
  ex: string;
  exLogo: string;
  sizeCents: number;
  entry: number;
  mark: number;
  liq: number;
  pnlCents: number;
  dist: number;
  risk?: boolean;
}
interface ProtoLog {
  t: string;
  level: string;
  src: string;
}
interface PrototypeData {
  todo: ProtoTodo[];
  todoLong: ProtoTodo[];
  projects: ProtoProject[];
  projectsLong: ProtoProject[];
  projectsMany: ProtoProject[];
  positions: ProtoPosition[];
  log: ProtoLog[];
  stats: Record<string, number>;
}

// The prototype builds the dashboard's tiles itself (data.js); the stub must show the very same data.
function prototypeData(): PrototypeData {
  const root = join(import.meta.dirname, "..", "..", "..", "..", "..", "prototype");
  const context: { window: { OBSYD?: { data: PrototypeData } } } = { window: {} };
  runInNewContext(readFileSync(join(root, "data.js"), "utf8"), context);
  const data = context.window.OBSYD?.data;
  if (!data) throw new Error("the prototype has no data");
  return data;
}

const cents = (usd: { raw: string; decimals: number }) => {
  expect(usd.decimals).toBe(2);
  return Number(usd.raw);
};

describe("the dashboard tiles of the reference (B04)", () => {
  const data = prototypeData();

  it("lists the To Do tasks of the reference", () => {
    const shown = (rows: ReturnType<typeof demoTodo>) =>
      rows.map(({ task, project, left, total }) => ({ task, project, left, total }));
    expect(shown(demoTodo("normal"))).toEqual(data.todo);
    expect(shown(demoTodo("long"))).toEqual(data.todoLong);
  });

  it("counts the statistics of the reference", () => {
    const s = data.stats;
    expect(demoStats()).toEqual({
      profiles: s.profiles,
      networks: s.networks,
      exchangeAccounts: s.exchanges,
      runsDone: s.runsDone,
      runsWithErrors: s.runsFailed,
    });
  });

  it("lists the projects of the reference with their progress", () => {
    const want = { normal: data.projects, long: data.projectsLong, many: data.projectsMany };
    for (const kind of ["normal", "long", "many"] as const) {
      const rows = demoDashProjects(kind).map((p) => ({
        name: p.name,
        done: p.profiles.done,
        total: p.profiles.total,
        status: p.status,
      }));
      expect(rows).toEqual(want[kind]);
    }
  });

  it("holds the futures positions of the reference", () => {
    const rows = demoPositions().map((p) => ({
      pair: p.pair,
      side: p.side,
      lev: p.leverage,
      ex: p.exchangeName.toLowerCase(),
      sizeCents: cents(p.size),
      entry: Number(p.entry),
      mark: Number(p.mark),
      liq: Number(p.liquidation),
      pnlCents: cents(p.pnl),
      dist: p.distanceBp / 10_000,
      risk: p.atRisk,
    }));
    expect(rows).toEqual(
      data.positions.map(({ exLogo: _, ...p }) => ({
        ...p,
        ex: p.ex.toLowerCase(),
        risk: p.risk === true,
      })),
    );
  });

  it("shows the reference's recent events newest first, the audit left out", () => {
    const shown = (lines: ReturnType<typeof demoDashLog>) =>
      lines.map((l) => ({ at: Date.parse(`${l.at}Z`), level: l.level }));
    const proto = (list: ProtoLog[]) =>
      list.filter((e) => e.src !== "audit").map((e) => ({ at: Date.parse(e.t), level: e.level }));
    expect(shown(demoDashLog("normal"))).toEqual(proto(data.log.slice(0, 6)));
    expect(shown(demoDashLog("many"))).toEqual(
      proto([...data.log, ...data.log, ...data.log, ...data.log]),
    );
    const seqs = demoDashLog("many").map((l) => l.seq);
    expect(new Set(seqs).size).toBe(seqs.length);
  });
});

describe("the To Do tasks of the stub dashboard (CK01)", () => {
  it("name projects the stub's project card knows, so «Open» stays on their progress", () => {
    // On the dashboard the card's summary reads the tile's projects, its tabs the stub's projects list.
    for (const kind of ["normal", "long"] as const) {
      const tile = new Set(demoDashProjects(kind).map((project) => project.id));
      const known = new Set(demoProjects(kind).map((project) => project.id));
      const ids = demoTodo(kind).map((row) => row.projectId);
      expect(ids.filter((id) => !tile.has(id) || !known.has(id))).toEqual([]);
      expect([...tile].filter((id) => !known.has(id))).toEqual([]);
    }
  });
});
