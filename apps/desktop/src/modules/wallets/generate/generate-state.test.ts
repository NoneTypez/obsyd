import { describe, expect, it } from "vitest";
import { canPreview, countOf, createdOf, toggle, totalOf } from "./generate-state";

describe("the generation form (W03)", () => {
  it("takes a whole count from 1 to 1000", () => {
    expect(countOf("10")).toBe(10);
    expect(countOf(" 1000 ")).toBe(1000);
    for (const text of ["", "0", "1001", "2.5", "-3", "ten", "1e2"])
      expect(countOf(text)).toBeNull();
  });

  it("needs a network and a valid count before the preview", () => {
    expect(canPreview({ chains: ["evm"], count: "10" })).toBe(true);
    expect(canPreview({ chains: [], count: "10" })).toBe(false);
    expect(canPreview({ chains: ["evm"], count: "0" })).toBe(false);
  });

  it("counts every network times the count", () => {
    expect(totalOf({ chains: ["evm", "ton", "sui"], count: "20" })).toBe(60);
    expect(totalOf({ chains: ["evm"], count: "x" })).toBe(0);
  });

  it("ticks and unticks a network, keeping the order of the list", () => {
    const all = ["evm", "bitcoin", "ton"];
    expect(toggle(["evm", "ton"], "bitcoin", true, all)).toEqual(["evm", "bitcoin", "ton"]);
    expect(toggle(["evm", "ton"], "evm", false, all)).toEqual(["ton"]);
  });

  it("adds up the wallets of the report", () => {
    expect(
      createdOf({
        created: [
          { chain: "evm", count: 10 },
          { chain: "evm", count: 5 },
        ],
      }),
    ).toBe(15);
  });
});
