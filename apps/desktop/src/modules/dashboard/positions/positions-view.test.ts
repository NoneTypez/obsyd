import { describe, expect, it } from "vitest";
import { plainNumber, signedUsd } from "./positions-view";

describe("a futures position (B04)", () => {
  it("signs the result in whole dollars", () => {
    expect(signedUsd("en", { raw: "-3000", decimals: 2 })).toEqual({
      text: "−$30",
      negative: true,
    });
    expect(signedUsd("en", { raw: "15500", decimals: 2 })).toEqual({
      text: "+$155",
      negative: false,
    });
  });

  it("shows a price with up to two decimals, as the prototype's numbers", () => {
    expect(plainNumber("en", "3412")).toBe("3,412");
    expect(plainNumber("en", "3.84")).toBe("3.84");
    expect(plainNumber("en", "182.4")).toBe("182.40");
  });
});
