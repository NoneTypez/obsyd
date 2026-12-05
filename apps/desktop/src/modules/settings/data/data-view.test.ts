import { describe, expect, it } from "vitest";
import type { SetInfo } from "../../../core/bindings";
import { CHOOSE, dataRows, everything } from "./data-view";

const info = (set: SetInfo["set"], rows: number, gated: boolean[]): SetInfo => ({
  set,
  rows,
  columns: gated.map((g, i) => ({ key: `c${i}`, gated: g })),
  period: false,
});

describe("the Data tab's view (O02)", () => {
  it("counts the secret columns of each set in the core's order", () => {
    const infos = [info("wallets", 14, [false, true]), info("prices", 48, [false, false])];
    expect(dataRows(infos)).toEqual([
      { set: "wallets", rows: 14, secret: 1 },
      { set: "prices", rows: 48, secret: 0 },
    ]);
  });

  it("chooses nothing for «Choose data…» and every set for «Export everything»", () => {
    expect(CHOOSE).toEqual({ sets: [], focus: "wallets" });
    const infos = [info("wallets", 1, []), info("audit", 2, [])];
    expect(everything(infos)).toEqual({ sets: ["wallets", "audit"], focus: "wallets" });
  });
});
