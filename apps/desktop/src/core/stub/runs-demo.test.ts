import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import type { RunRow } from "../runs-service";
import { demoActive, demoHistory } from "./runs-demo";

interface PrototypeRun {
  id: string;
  project: string;
  plugin: string;
  status: string;
  done: number;
  total: number;
  spentCents: number;
  limitCents: number;
  startIso: string;
  minutes?: number;
  minutesLeft?: number;
}
type RunList = Record<"active" | "normal" | "long" | "many", PrototypeRun[]>;

// The prototype builds its demo data itself (data.js): the stub gives the same runs.
function prototypeRuns(): RunList {
  const file = join(import.meta.dirname, "..", "..", "..", "..", "..", "prototype", "data.js");
  const context: { window: { OBSYD?: { data: { runList: RunList } } } } = { window: {} };
  runInNewContext(readFileSync(file, "utf8"), context);
  const list = context.window.OBSYD?.data.runList;
  if (!list) throw new Error("the prototype has no runs");
  return list;
}

const STATE: Record<string, string> = { doneErr: "doneErrors" };

/** A row in the prototype's terms: the start in UTC, the minutes it took, money in cents. */
function asPrototype(row: RunRow) {
  const start = Date.parse(`${row.startedAt}Z`);
  return {
    id: row.id,
    project: row.project,
    plugin: row.plugin,
    status: row.status,
    done: row.actions.done,
    total: row.actions.total,
    spentCents: Number(row.spent.raw),
    limitCents: Number(row.limit?.raw),
    startIso: new Date(start).toISOString().replace(".000Z", "Z"),
    minutes: row.finishedAt ? (Date.parse(`${row.finishedAt}Z`) - start) / 60_000 : undefined,
  };
}

function expected(run: PrototypeRun) {
  return {
    ...run,
    status: STATE[run.status] ?? run.status,
    startIso: run.startIso.replace(".000Z", "Z"),
  };
}

describe("the demo runs (RN02)", () => {
  const list = prototypeRuns();

  it.each(["normal", "long", "many"] as const)("gives the %s history of the prototype", (name) => {
    expect(demoHistory(name).map(asPrototype)).toEqual(list[name].map(expected));
  });

  it("gives the runs that go on, their time left from now", () => {
    const now = Date.UTC(2026, 10, 13, 21, 42);
    const rows = demoActive(now);
    const shown = rows.map((row) => ({
      ...asPrototype(row),
      minutes: undefined,
      minutesLeft: Math.floor((Date.parse(row.deadline ?? "") - now) / 60_000),
    }));
    expect(shown).toEqual(list.active.map((run) => ({ ...expected(run), minutes: undefined })));
    expect(rows[0]?.targets.total).toBe(50);
  });
});
