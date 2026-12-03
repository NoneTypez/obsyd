import { describe, expect, it } from "vitest";
import type { TodoRow } from "../../../core/dashboard-service";
import type { RunRow } from "../../../core/runs-service";
import { currentWork } from "./work-view";

const run = (id: string, status: RunRow["status"]): RunRow => ({
  id,
  project: "Nebula L2",
  plugin: "claim",
  status,
  actions: { done: 1, total: 2 },
  spent: { raw: "1", decimals: 2 },
  limit: { raw: "2", decimals: 2 },
  startedAt: "2026-11-13T17:06:00",
  finishedAt: null,
  deadline: null,
  targets: { total: 1, failed: 0, stopped: 0 },
});
const todo: TodoRow = {
  taskId: "t1",
  task: "Daily check-in",
  projectId: "p1",
  project: "Helix Lend",
  left: 38,
  total: 52,
};

describe("the current work (B04)", () => {
  it("is the runs that go on, running and paused, in the core's order", () => {
    const runs = [run("a", "running"), run("b", "done"), run("c", "paused")];
    expect(currentWork(runs, [todo])).toEqual({ kind: "runs", runs: [runs[0], runs[2]] });
  });

  it("is the To Do list when no run goes on", () => {
    expect(currentWork([run("b", "done")], [todo])).toEqual({ kind: "todo", todo: [todo] });
    expect(currentWork([], [])).toEqual({ kind: "todo", todo: [] });
  });
});
