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

describe("the start of a reference settings tab (S01)", () => {
  const settings = (tab: string | undefined) => ({
    screen: "settings",
    state: "normal",
    overlay: undefined,
    lang: "en" as const,
    extra: tab === undefined ? {} : { tab },
  });

  it("opens the tab the reference names, the general one on the bare path", () => {
    expect(initialRoute(settings("about"))).toBe("/settings/about");
    expect(initialRoute(settings("general"))).toBe("/settings");
    expect(initialRoute(settings(undefined))).toBe("/settings");
  });
});
