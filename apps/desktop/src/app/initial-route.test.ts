import { describe, expect, it } from "vitest";
import { initialRoute } from "./initial-route";

describe("the start of a reference run card (RN04)", () => {
  it("opens the card of the reference run", () => {
    const dev = {
      screen: "run",
      state: "running",
      overlay: undefined,
      lang: "en" as const,
      extra: {},
    };
    expect(initialRoute(dev)).toBe("/runs/r1");
  });
});
