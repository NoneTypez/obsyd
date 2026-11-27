// The plugin template and its rules stay true to the SDK (PL06, ADR 0081): the template carries a copy of the
// SDK types for use outside this repository, compiles on its own, and docs/PLUGINS.md names every request
// and every refusal code of the SDK.
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SDK = join(ROOT, "packages", "plugin-sdk", "src");
const TEMPLATE = join(ROOT, "templates", "plugin");
const DOCS = readFileSync(join(ROOT, "docs", "PLUGINS.md"), "utf8");

/** The string literals of one union type alias of an SDK file. */
function unionOf(file: string, name: string): string[] {
  const source = readFileSync(join(SDK, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const start = source.indexOf(`export type ${name} =`);
  const body = source.slice(start, source.indexOf(";", start));
  return [...body.matchAll(/"([^"]+)"/g)].map((match) => match[1] ?? "");
}

describe("the plugin template", () => {
  it("carries a byte-equal copy of the SDK types in its hidden .sdk folder", () => {
    const sdk = readdirSync(SDK).sort();
    expect(readdirSync(join(TEMPLATE, ".sdk")).sort()).toEqual(sdk);
    for (const file of sdk) {
      expect(readFileSync(join(TEMPLATE, ".sdk", file), "utf8"), file).toBe(
        readFileSync(join(SDK, file), "utf8"),
      );
    }
  });

  it("compiles on its own, with nothing from this repository", () => {
    const tsc = join(
      ROOT,
      "node_modules",
      ".bin",
      process.platform === "win32" ? "tsc.cmd" : "tsc",
    );
    const run = spawnSync(tsc, ["-p", join(TEMPLATE, "tsconfig.json")], {
      encoding: "utf8",
      shell: process.platform === "win32",
    });
    expect(run.stdout + run.stderr).toBe("");
    expect(run.status).toBe(0);
  });
});

describe("docs/PLUGINS.md", () => {
  it.each([
    ["plugin.ts", "RefusalCode"],
    ["manifest.ts", "PluginRequest"],
  ])("names every value of %s %s", (file, name) => {
    const values = unionOf(file, name);
    expect(values.length).toBeGreaterThan(3);
    expect(values.filter((value) => !DOCS.includes(`\`${value}\``))).toEqual([]);
  });
});
