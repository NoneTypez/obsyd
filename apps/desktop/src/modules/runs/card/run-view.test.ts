import { describe, expect, it } from "vitest";
import type { RunDetail, RunLogLine, RunTargetRow } from "../../../core/runs-service";
import { demoRunDetail, demoRunLog } from "../../../core/stub/run-detail-demo";
import {
  actionsOf,
  bannerOf,
  countsOf,
  errorKey,
  limitsOf,
  logText,
  orderTargets,
  plannedOf,
  usdOfText,
} from "./run-view";

const NOW = Date.UTC(2026, 10, 13, 21, 42);
const t = (key: string, vars?: Record<string, string | number>) =>
  vars ? `${key}${JSON.stringify(vars)}` : key;

const target = (id: string, status: RunTargetRow["status"]): RunTargetRow => ({
  id,
  name: id,
  status,
  stepsDone: 0,
  attempts: 0,
  error: null,
});

describe("the run card view (RN04)", () => {
  it("counts the targets by status", () => {
    expect(countsOf(demoRunDetail("running", NOW).targets)).toEqual({
      done: 29,
      failed: 3,
      running: 1,
      queued: 17,
      stopped: 0,
    });
  });

  it("puts the target in flight first, then the failed, then the rest in their order", () => {
    const rows = [
      target("a", "done"),
      target("b", "failed"),
      target("c", "running"),
      target("d", "queued"),
    ];
    expect(orderTargets(rows).map((r) => r.id)).toEqual(["c", "b", "a", "d"]);
  });

  it("measures each limit: spent, actions and the time from the permit", () => {
    const [spend, actions, time] = limitsOf(demoRunDetail("running", NOW), NOW);
    expect(spend).toMatchObject({ percent: 52, full: false });
    expect(actions).toMatchObject({ value: 73, limit: 150, percent: 49, full: false });
    expect(time).toMatchObject({ value: 276, limit: 360, percent: 77, full: false });
    const atLimit = limitsOf(demoRunDetail("stopped-limit", NOW), NOW);
    expect(atLimit[0]).toMatchObject({ percent: 100, full: true });
  });

  it("counts the steps done against the steps planned", () => {
    expect(plannedOf(demoRunDetail("running", NOW))).toEqual({ done: 62, total: 100 });
  });

  it("reads an error word in the catalog's words, the node's silence as the RPC", () => {
    expect(errorKey("nonce")).toBe("rn.err.nonce");
    expect(errorKey("timeout")).toBe("rn.err.rpc");
    expect(errorKey("other")).toBeNull();
    expect(errorKey(null)).toBeNull();
  });

  it("chooses the banner of each ending", () => {
    const of = (state: Parameters<typeof demoRunDetail>[0]) => bannerOf(demoRunDetail(state, NOW));
    expect(of("running")).toBeNull();
    expect(of("paused")).toMatchObject({ key: "rn.b.paused", icon: "pause" });
    expect(of("stopped-user")).toMatchObject({ key: "rn.b.stopped", icon: "stop" });
    expect(of("stopped-limit")).toMatchObject({ key: "rn.b.limit", plural: 10 });
    expect(of("done")).toMatchObject({ key: "rn.b.done", tone: "ok" });
    expect(of("done-errors")).toMatchObject({ key: "rn.b.doneErr", plural: 6 });
    expect(of("failed")).toMatchObject({ key: "rn.b.failed", tone: "bad", plural: 32 });
    const deadline: RunDetail = { ...demoRunDetail("stopped-limit", NOW), stopReason: "deadline" };
    expect(bannerOf(deadline)).toMatchObject({ key: "rn.status.limit" });
  });

  it("offers the actions of each status, the main one last", () => {
    const of = (status: Parameters<typeof actionsOf>[0]) =>
      actionsOf(status).map((a) => `${a.id}:${a.kind ?? "plain"}`);
    expect(of("running")).toEqual(["pause:plain", "retry:ghost", "stop:danger"]);
    expect(of("paused")).toEqual(["resume:primary", "retry:ghost", "stop:danger"]);
    expect(of("done")).toEqual(["log:ghost", "new:primary"]);
    expect(of("doneErrors")).toEqual(["log:ghost", "again:primary"]);
    expect(of("failed")).toEqual(["log:ghost", "rest:plain", "again:primary"]);
    expect(of("interrupted")).toEqual(["log:ghost", "rest:plain", "again:primary"]);
    expect(of("stopped")).toEqual(["log:ghost", "again:plain", "rest:primary"]);
    expect(of("limit")).toEqual(["log:ghost", "again:plain", "rest:primary"]);
  });

  it("reads exact decimal dollars", () => {
    expect(usdOfText("412.5")).toEqual({ raw: "4125", decimals: 1 });
    expect(usdOfText("800")).toEqual({ raw: "800", decimals: 0 });
  });

  it("words a line of the log with its target, its error and its money", () => {
    const line = (event: string): RunLogLine => {
      const found = demoRunLog("stopped-limit").find((l) => l.event === event);
      if (!found) throw new Error(event);
      return found;
    };
    expect(logText(line("start"), t, "en")).toBe(
      'rn.ev.start{"limit":"$800","actions":"150","hours":"6"}',
    );
    expect(logText(line("limitReached"), t, "en")).toBe(
      'rn.ev.limitReached{"spent":"$800","limit":"$800"}',
    );
    const failed = line("failedItem");
    expect(logText(failed, t, "en")).toBe(
      `rn.ev.failedItem{"err":"rn.err.${failed.vars[0]?.value}","profile":"${failed.target}"}`,
    );
  });
});
