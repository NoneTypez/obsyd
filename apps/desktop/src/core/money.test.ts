import { describe, expect, it } from "vitest";
import { centsPerItem, usdSortKey } from "./money";

describe("exact values for sorting", () => {
  it("sorts values exactly whatever their scale, and a missing one last", () => {
    const key = (raw: string, decimals: number) => usdSortKey({ raw, decimals }) ?? -1n;
    expect(key("1428000", 2)).toBe(key("14280", 0));
    expect(key("100000000000000000000001", 22)).toBeGreaterThan(key("1", 0));
    expect(key("999999", 6)).toBeLessThan(key("1", 0));
    expect(usdSortKey(null)).toBeNull();
  });
});

describe("a share of an exact value (J03 «Fee per transaction»)", () => {
  it("divides exactly and rounds to whole cents, half a cent up", () => {
    expect(centsPerItem({ raw: "462600", decimals: 2 }, 7795)).toBe(59n);
    expect(centsPerItem({ raw: "1", decimals: 2 }, 2)).toBe(1n);
    expect(centsPerItem({ raw: "123456789", decimals: 18 }, 1)).toBe(0n);
    expect(centsPerItem({ raw: "5", decimals: 0 }, 3)).toBe(167n);
  });

  it("has no share of nothing", () => {
    expect(centsPerItem(null, 3)).toBeNull();
    expect(centsPerItem({ raw: "5", decimals: 0 }, 0)).toBeNull();
  });
});
