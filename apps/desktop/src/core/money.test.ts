import { describe, expect, it } from "vitest";
import { usdSortKey } from "./money";

describe("exact values for sorting", () => {
  it("sorts values exactly whatever their scale, and a missing one last", () => {
    const key = (raw: string, decimals: number) => usdSortKey({ raw, decimals }) ?? -1n;
    expect(key("1428000", 2)).toBe(key("14280", 0));
    expect(key("100000000000000000000001", 22)).toBeGreaterThan(key("1", 0));
    expect(key("999999", 6)).toBeLessThan(key("1", 0));
    expect(usdSortKey(null)).toBeNull();
  });
});
