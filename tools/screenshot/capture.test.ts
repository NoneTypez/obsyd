import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { describe, expect, it } from "vitest";
import { currentPath } from "./paths.ts";
import { buildStub, REPO_ROOT, takeScreenshots } from "./run.ts";
import { loadStates, selectState } from "./select.ts";

// Integration test: it builds the stub app and drives the installed Chrome.
describe("takeScreenshots", () => {
  it("writes a 1440x900 file named like the reference, and the same bytes twice", async () => {
    buildStub();
    const entry = selectState(loadStates(), { screen: "welcome", state: "normal", params: {} });
    const size = { width: 1440, height: 900 };
    const a = mkdtempSync(join(tmpdir(), "obsyd-shot-a-"));
    const b = mkdtempSync(join(tmpdir(), "obsyd-shot-b-"));

    const [first] = await takeScreenshots({ entry, langs: ["ru"], size, outRoot: a });
    const [second] = await takeScreenshots({ entry, langs: ["ru"], size, outRoot: b });

    expect(first).toBe(currentPath(a, entry, "ru", size));
    expect(first?.endsWith("welcome__normal__ru.png")).toBe(true);
    const bytes = readFileSync(first ?? "");
    expect(bytes.readUInt32BE(16)).toBe(1440);
    expect(bytes.readUInt32BE(20)).toBe(900);
    expect(readFileSync(second ?? "").equals(bytes)).toBe(true);
    expect(REPO_ROOT).toBeTruthy();
  }, 120_000);

  it("writes one file per requested language", async () => {
    const entry = selectState(loadStates(), { screen: "welcome", state: "normal", params: {} });
    const out = mkdtempSync(join(tmpdir(), "obsyd-shot-l-"));
    const files = await takeScreenshots({
      entry,
      langs: ["en", "ru"],
      size: { width: 1440, height: 900 },
      outRoot: out,
    });
    expect(files.map((f) => basename(f))).toEqual([
      "welcome__normal__en.png",
      "welcome__normal__ru.png",
    ]);
  }, 120_000);
});
