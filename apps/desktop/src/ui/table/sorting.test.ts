import { describe, expect, it } from "vitest";
import { compareValues, cycleSort } from "./sorting";

describe("compareValues", () => {
  it("compares numbers as numbers, not as text", () => {
    expect(compareValues("number", 9, 10)).toBeLessThan(0);
    expect(compareValues("number", 10, 9)).toBeGreaterThan(0);
    expect(compareValues("number", 7, 7)).toBe(0);
  });

  it("compares BigInt exactly, past the float range", () => {
    const a = 9007199254740993n;
    const b = 9007199254740992n;
    expect(compareValues("bigint", a, b)).toBeGreaterThan(0);
    expect(compareValues("bigint", b, a)).toBeLessThan(0);
  });

  it("compares text without regard to case or accents", () => {
    expect(compareValues("text", "apple", "Banana")).toBeLessThan(0);
    expect(compareValues("text", "Zebra", "apple")).toBeGreaterThan(0);
    expect(compareValues("text", "résumé", "Resume")).toBe(0);
  });
});

describe("cycleSort", () => {
  it("goes none → ascending → descending → none on one column", () => {
    const first = cycleSort([], "balance");
    expect(first).toEqual([{ id: "balance", desc: false }]);
    const second = cycleSort(first, "balance");
    expect(second).toEqual([{ id: "balance", desc: true }]);
    expect(cycleSort(second, "balance")).toEqual([]);
  });

  it("sorts by one column at a time: a new column replaces the old one", () => {
    const state = cycleSort([{ id: "label", desc: true }], "balance");
    expect(state).toEqual([{ id: "balance", desc: false }]);
  });
});
