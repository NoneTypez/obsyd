import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { comparePath, currentPath, referencePath } from "./paths.ts";
import type { StateEntry } from "./select.ts";

const entry: StateEntry = {
  id: 1,
  module: 0,
  screen: "welcome",
  state: "normal",
  name: "welcome__normal",
  query: "?screen=welcome&state=normal",
  shots: { en: "welcome__normal__en.png", ru: "welcome__normal__ru.png" },
};

describe("screenshot paths", () => {
  it("names the current screenshot like the reference file", () => {
    expect(currentPath("/repo", entry, "ru", { width: 1440, height: 900 })).toBe(
      join("/repo", "screenshots", "current", "welcome__normal__ru.png"),
    );
  });

  it("puts a non-default size into its own folder", () => {
    expect(currentPath("/repo", entry, "en", { width: 1200, height: 800 })).toBe(
      join("/repo", "screenshots", "current", "1200x800", "welcome__normal__en.png"),
    );
  });

  it("finds the reference file in the reference folder", () => {
    expect(referencePath("/ref", entry, "ru")).toBe(join("/ref", "welcome__normal__ru.png"));
  });

  it("names the comparison like the reference file", () => {
    expect(comparePath("/repo", entry, "en", { width: 1440, height: 900 })).toBe(
      join("/repo", "screenshots", "compare", "welcome__normal__en.png"),
    );
  });
});
