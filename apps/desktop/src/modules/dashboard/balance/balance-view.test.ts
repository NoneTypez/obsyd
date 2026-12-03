import { describe, expect, it } from "vitest";
import type { ChartPoint } from "../../../core/portfolio-service";
import { centsSeries, changeOf, hasHistory } from "./balance-view";

const point = (raw: string, decimals = 2): ChartPoint => ({
  ts: "2026-11-13T21:42:00",
  usd: { raw, decimals },
});

describe("the balance tile's numbers (DB-01)", () => {
  it("needs two points to draw; one snapshot is no history (criterion 1)", () => {
    expect(hasHistory([])).toBe(false);
    expect(hasHistory([point("100")])).toBe(false);
    expect(hasHistory([point("100"), point("120")])).toBe(true);
  });

  it("counts the change of the period exactly, across scales, with its share in tenths of a percent", () => {
    // $171,850.00 → $184,326.40: +$12,476.40, +7.26 % → 7.3 %.
    const change = changeOf([point("17185000"), point("18432640"), point("184326400000", 6)]);
    expect(change).toEqual({
      negative: false,
      abs: { raw: "12476400000", decimals: 6 },
      share: 0.073,
    });
  });

  it("marks a fall and reads no change from fewer than two points", () => {
    expect(changeOf([point("1000"), point("992")])).toEqual({
      negative: true,
      abs: { raw: "8", decimals: 2 },
      share: -0.008,
    });
    expect(changeOf([point("1000")])).toBeNull();
    expect(changeOf([point("0"), point("5")])?.share).toBe(0);
  });

  it("gives the series in cents for drawing", () => {
    expect(centsSeries([point("1234"), point("1234567", 4)])).toEqual([1234, 12345.67]);
  });
});
