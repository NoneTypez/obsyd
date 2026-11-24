import { describe, expect, it } from "vitest";
import { screenKey } from "./screen-key";

describe("the key of a screen (C06, P03)", () => {
  it("is the path of a section or a sub-page", () => {
    expect(screenKey("/wallets", {})).toBe("/wallets");
    expect(screenKey("/wallets/batch", {})).toBe("/wallets/batch");
  });

  it("leaves the tab out, so a card stays one screen while its tabs change", () => {
    expect(screenKey("/profiles/farm014/notes", { profile: "farm014", tab: "notes" })).toBe(
      "/profiles/farm014",
    );
    expect(screenKey("/exchanges/binance/spot", { exchange: "binance", tab: "spot" })).toBe(
      "/exchanges/binance",
    );
    expect(screenKey("/profiles/farm014", { profile: "farm014" })).toBe("/profiles/farm014");
  });
});
