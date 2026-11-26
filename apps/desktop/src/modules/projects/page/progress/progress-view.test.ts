import { describe, expect, it } from "vitest";
import type { ProgressMatrix } from "../../../../core/projects-service";
import { finishedCount, isEmptyMatrix, shownRows } from "./progress-view";

const matrix: ProgressMatrix = {
  tasks: [
    { id: "t1", label: "Bridge" },
    { id: "t2", label: "Swap" },
  ],
  rows: [
    { profileId: "p2", name: "Farm 002", done: ["t1"] },
    { profileId: "p1", name: "Farm 001", done: ["t1", "t2"] },
  ],
  wallets: [],
};

describe("the progress tab (J03)", () => {
  it("counts the profiles that finished every task", () => {
    expect(finishedCount(matrix)).toBe(1);
  });

  it("shows every profile, or the unfinished ones, in the core's order", () => {
    expect(shownRows(matrix, "all").map((r) => r.profileId)).toEqual(["p2", "p1"]);
    expect(shownRows(matrix, "incomplete").map((r) => r.profileId)).toEqual(["p2"]);
  });

  it("is empty without tasks or without profiles", () => {
    expect(isEmptyMatrix(matrix)).toBe(false);
    expect(isEmptyMatrix({ ...matrix, tasks: [] })).toBe(true);
    expect(isEmptyMatrix({ ...matrix, rows: [] })).toBe(true);
  });
});
