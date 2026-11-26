import { describe, expect, it } from "vitest";
import type { ProgressMatrix } from "../../../../core/projects-service";
import { demoMatrix } from "../../../../core/stub/project-progress-demo";
import { firstOpenTask, markChoices, markTarget } from "./mark-state";

const matrix: ProgressMatrix = {
  tasks: [
    { id: "t1", label: "Bridge" },
    { id: "t2", label: "Swap" },
  ],
  rows: [
    { profileId: "p2", name: "Farm 002", done: ["t1"] },
    { profileId: "p1", name: "Farm 001", done: ["t1", "t2"] },
  ],
  wallets: [
    { id: "w1", profileId: "p1", chain: "evm" },
    { id: "w2", profileId: "p2", chain: "evm" },
    { id: "w3", profileId: "p2", chain: "solana" },
  ],
};

describe("«Mark done manually» (J03)", () => {
  it("offers the profiles and their wallets that have not done the task", () => {
    expect(markChoices(matrix, "t2", "profile")).toEqual([{ value: "p2", label: "Farm 002" }]);
    expect(markChoices(matrix, "t2", "wallet")).toEqual([
      { value: "w2", label: "Farm 002 · EVM" },
      { value: "w3", label: "Farm 002 · SOL" },
    ]);
    expect(markChoices(matrix, "t1", "profile")).toEqual([]);
  });

  it("opens on the first task someone has not done, else the first", () => {
    expect(firstOpenTask(matrix)).toBe("t2");
    expect(firstOpenTask({ ...matrix, rows: [] })).toBe("t1");
    expect(firstOpenTask({ ...matrix, tasks: [], rows: [] })).toBeUndefined();
  });

  it("names the target the core is asked for", () => {
    expect(markTarget("profile", "p2")).toEqual({ profile: { id: "p2" } });
    expect(markTarget("wallet", "w3")).toEqual({ wallet: { id: "w3" } });
  });

  it("shows first, on the reference task, what the prototype shows (pjChoices)", () => {
    const demo = demoMatrix("normal");
    expect(markChoices(demo, "t4", "profile")[0]?.label).toBe("Farm 014");
    expect(markChoices(demo, "t4", "wallet")[0]?.label).toBe("Farm 014 · EVM");
  });

  it("offers every one of 200 profiles that has not done the task, in the core's order (J04)", () => {
    const many = demoMatrix("many");
    const open = many.rows.filter((row) => !row.done.includes("t4"));
    const choices = markChoices(many, "t4", "profile");
    expect(choices.map((c) => c.value)).toEqual(open.map((row) => row.profileId));
    expect(choices.length).toBeGreaterThan(20);
    expect(markChoices(many, "t4", "wallet")).toHaveLength(open.length);
  });
});
