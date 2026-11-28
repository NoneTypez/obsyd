import { describe, expect, it } from "vitest";
import type { DryRunReport, DryTarget, RunPlan } from "../../../core/runs-service";
import { estimateOf, passedOf, percentOf, problemsOf } from "./dry-view";

const usd = (raw: string, decimals: number) => ({ raw, decimals });

function target(address: string, change: Partial<DryTarget> = {}): DryTarget {
  return { address, spend: null, gas: null, outcome: "waiting", reason: null, ...change };
}

const PLAN: RunPlan = {
  targets: [
    { name: "Farm 001", address: "0xa" },
    { name: "Farm 002", address: "0xb" },
    { name: "Farm 003", address: "0xc" },
    { name: "Farm 004", address: "0xd" },
  ],
  skipped: [],
  steps: ["check", "claim"],
};

function report(targets: DryTarget[], change: Partial<DryRunReport> = {}): DryRunReport {
  return {
    done: targets.filter((t) => t.outcome !== "waiting" && t.outcome !== "checking").length,
    total: targets.length,
    going: false,
    finished: true,
    spend: usd("0", 0),
    gas: usd("0", 0),
    targets,
    ...change,
  };
}

describe("the dry run panel", () => {
  it("gives a checked target its exact estimate and nothing to one not checked yet", () => {
    const shown = report([
      target("0xa", { outcome: "passed", spend: usd("1400", 2) }),
      target("0xb", { outcome: "checking" }),
    ]);
    expect(estimateOf(shown, "0xa")).toEqual(usd("1400", 2));
    expect(estimateOf(shown, "0xb")).toBeNull();
    expect(estimateOf(shown, "0xz")).toBeNull();
    expect(estimateOf(null, "0xa")).toBeNull();
  });

  it("counts the targets that pass and how far the check is", () => {
    const shown = report(
      [
        target("0xa", { outcome: "passed" }),
        target("0xb", { outcome: "lowBalance" }),
        target("0xc", { outcome: "failed", reason: "rpc" }),
        target("0xd"),
      ],
      { done: 3, total: 4, going: true, finished: false },
    );
    expect(passedOf(shown)).toBe(1);
    expect(percentOf(shown)).toBe(75);
    expect(percentOf(report([], { done: 0, total: 0 }))).toBe(0);
  });

  it("names every target with a problem in the order of the plan, with the reason's words", () => {
    const shown = report([
      target("0xa", { outcome: "passed" }),
      target("0xb", { outcome: "failed", reason: "proxy" }),
      target("0xc", { outcome: "lowBalance" }),
      target("0xd", { outcome: "failed", reason: "network" }),
    ]);
    expect(problemsOf(shown, PLAN)).toEqual([
      { name: "Farm 002", key: "rn.err.proxy" },
      { name: "Farm 003", key: "rn.v.dry.problem" },
      { name: "Farm 004", key: "rn.item.failed" },
    ]);
    const rpc = report([target("0xa", { outcome: "failed", reason: "rpc" })]);
    expect(problemsOf(rpc, PLAN)).toEqual([{ name: "Farm 001", key: "rn.err.rpc" }]);
  });

  it("names a target the plan no longer has by its short address", () => {
    const address = "0x1234567890abcdef1234567890abcdef12345678";
    const shown = report([target(address, { outcome: "lowBalance" })]);
    expect(problemsOf(shown, PLAN)).toEqual([{ name: "0x1234…5678", key: "rn.v.dry.problem" }]);
  });
});
