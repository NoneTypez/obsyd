import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { DEMO_RUN_STATES, demoRunDetail, demoRunLog } from "./run-detail-demo";

interface ProtoItem {
  name: string;
  status: string;
  steps: number;
  attempts: number;
  err: string;
}
interface ProtoEvent {
  iso: string;
  level: string;
  step: string;
  key: string;
  vars: Record<string, string | number>;
}
interface ProtoDetail {
  project: string;
  plugin: string;
  status: string;
  items: ProtoItem[];
  planned: number;
  attempts: number;
  limits: { maxCents: number; maxActions: number; hours: number };
  spentCents: number;
  elapsed: number;
  events: ProtoEvent[];
}

// The prototype builds its run card itself (data.js `runDetail`): the stub gives the same run.
function prototypeDetails(): Record<string, ProtoDetail> {
  const file = join(import.meta.dirname, "..", "..", "..", "..", "..", "prototype", "data.js");
  const context: { window: { OBSYD?: { data: { runDetail: Record<string, ProtoDetail> } } } } = {
    window: {},
  };
  runInNewContext(readFileSync(file, "utf8"), context);
  const details = context.window.OBSYD?.data.runDetail;
  if (!details) throw new Error("the prototype has no run detail");
  return details;
}

const STATUS: Record<string, string> = { doneErr: "doneErrors" };
const NOW = Date.UTC(2026, 10, 13, 21, 42);
const minutes = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 60_000;

describe("the demo run card (RN04)", () => {
  const proto = prototypeDetails();

  it.each(DEMO_RUN_STATES)("%s has the prototype's run, limits and targets", (state) => {
    const want = proto[state] as ProtoDetail;
    const detail = demoRunDetail(state, NOW);
    expect(detail.project).toBe(want.project);
    expect(detail.plugin).toBe(want.plugin);
    expect(detail.status).toBe(STATUS[want.status] ?? want.status);
    expect(detail.spent).toEqual({ raw: String(want.spentCents), decimals: 2 });
    expect(detail.limit).toEqual({ raw: String(want.limits.maxCents), decimals: 2 });
    expect(detail.actions).toEqual({ done: want.attempts, total: want.limits.maxActions });
    expect(minutes(detail.approvedAt, detail.deadline)).toBe(want.limits.hours * 60);
    expect(minutes(detail.approvedAt, detail.finishedAt ?? new Date(NOW).toISOString())).toBe(
      want.elapsed,
    );
    expect(detail.steps * detail.targets.length).toBe(want.planned);
    expect(
      detail.targets.map((t) => ({
        name: t.name,
        status: t.status,
        steps: t.stepsDone,
        attempts: t.attempts,
        err: t.error ?? "",
      })),
    ).toEqual(
      want.items.map(({ name, status, steps, attempts, err }) => ({
        name,
        status,
        steps,
        attempts,
        err,
      })),
    );
  });

  it.each(DEMO_RUN_STATES)("%s has the prototype's log", (state) => {
    const want = (proto[state] as ProtoDetail).events;
    const lines = demoRunLog(state);
    expect(lines.map((l) => [Date.parse(`${l.at}Z`), l.level, l.step, l.event, l.target])).toEqual(
      want.map((e) => [
        Date.parse(e.iso),
        e.level,
        e.step,
        e.key,
        typeof e.vars.profile === "string" ? e.vars.profile : null,
      ]),
    );
  });

  it("writes the values as the core does: dollars, the spend limit, words", () => {
    const limit = demoRunLog("stopped-limit");
    const vars = (event: string) =>
      Object.fromEntries(
        (limit.find((l) => l.event === event)?.vars ?? []).map((v) => [v.name, v.value]),
      );
    expect(vars("start")).toEqual({ limit: "800", actions: "150", hours: "6" });
    expect(vars("nearLimit")).toEqual({ spent: "760", limit: "800" });
    expect(vars("limitReached")).toEqual({ limit: "spend", spent: "800", max: "800" });
    expect(vars("failedItem").err).toBeTypeOf("string");
  });
});
