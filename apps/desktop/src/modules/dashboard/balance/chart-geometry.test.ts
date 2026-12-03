import { describe, expect, it } from "vitest";
import { formatUsd } from "../../../core/format";
import { prototypeChart } from "./chart.prototype.testing";
import { chartGeometry, indexAt, labelIndices, pointTop, TIP_AT, tipFlips } from "./chart-geometry";

const SERIES = [
  [1708000, 1712000, 1709500, 1725000, 1740100, 1731000, 1760000, 1843264],
  [500, 500, 500],
  [100, 90, 120, 80, 150, 60, 200, 10, 300, 5],
];

describe("the chart of the balance tile (DB-01, port of the prototype's chart())", () => {
  it("draws the same line and the same three ticks as the prototype", () => {
    for (const values of SERIES) {
      const ours = chartGeometry(values);
      const theirs = prototypeChart(values);
      expect(ours.line).toBe(theirs.line);
      expect(ours.ticks.map((t) => t.top)).toEqual(theirs.ticks.map((t) => t.top));
      const texts = ours.ticks.map((t) =>
        formatUsd("en", BigInt(Math.round(t.cents)), {
          notation: "compact",
          maximumFractionDigits: 0,
        }),
      );
      expect(texts).toEqual(theirs.ticks.map((t) => t.text));
    }
  });

  it("fills the area under the line down to the bottom", () => {
    const { line, area } = chartGeometry([1, 2, 3]);
    expect(area).toBe(`${line} L100 100 L0 100Z`);
  });

  it("finds the nearest point under the pointer and places the tip on it", () => {
    expect(indexAt(0, 30)).toBe(0);
    expect(indexAt(0.5, 30)).toBe(15);
    expect(indexAt(1.4, 30)).toBe(29);
    expect(indexAt(-0.2, 30)).toBe(0);
    const values = [10, 20, 30];
    expect(pointTop(values, 1)).toBeCloseTo(50);
    expect(Math.round((30 - 1) * TIP_AT)).toBe(21);
    expect(tipFlips(0.7)).toBe(false);
    expect(tipFlips(0.71)).toBe(true);
  });

  it("labels the first, the middle and the last point", () => {
    expect(labelIndices(30)).toEqual([0, 15, 29]);
    expect(labelIndices(24)).toEqual([0, 12, 23]);
  });
});
