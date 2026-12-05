import { describe, expect, it } from "vitest";
import { KIT_RUNS, spentPercent } from "./kit-data";

describe("the kit runs (Z01)", () => {
  it("fill the meter by the spent share rounded half up, as the prototype's Math.round", () => {
    expect(KIT_RUNS.map(spentPercent)).toEqual([52, 32]);
  });
});
