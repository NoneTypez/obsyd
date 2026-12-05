import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseExceptions } from "./exceptions.ts";
import { referencePath } from "./paths.ts";
import { REPO_ROOT } from "./run.ts";
import { loadStates } from "./select.ts";
import { parseAgreed } from "./verdict.ts";

// Z01, criterion 2: no state without a screenshot. Every record of the reference list names its two shots, each name
// once; when the reference folder is at hand, both shots are there; the agreed differences name real states only.
const states = loadStates();
const referenceDir = process.env.OBSYD_REFERENCE_DIR;

describe("the reference state list", () => {
  it("names every state once, with an EN and an RU shot of its own name", () => {
    const names = states.map((s) => s.name);
    expect(new Set(names).size).toBe(names.length);
    for (const state of states)
      expect(state.shots).toEqual({ en: `${state.name}__en.png`, ru: `${state.name}__ru.png` });
  });

  it.runIf(referenceDir)("has both reference shots of every state", () => {
    const missing = states.flatMap((state) =>
      (["en", "ru"] as const)
        .map((lang) => referencePath(referenceDir ?? "", state, lang))
        .filter((file) => !existsSync(file)),
    );
    expect(missing).toEqual([]);
  });

  it("keeps agreed differences for real states only", () => {
    const text = readFileSync(join(REPO_ROOT, "tools", "screenshot", "agreed.json"), "utf8");
    expect(() => parseAgreed(text, new Set(states.map((s) => s.name)))).not.toThrow();
  });

  it("keeps accessibility exceptions readable, each with its decision (Z02)", () => {
    const text = readFileSync(
      join(REPO_ROOT, "tools", "screenshot", "a11y-exceptions.json"),
      "utf8",
    );
    expect(() => parseExceptions(text)).not.toThrow();
  });
});
