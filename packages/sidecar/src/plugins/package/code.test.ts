// The code rules of a plugin package (PL06, ADR 0081): what Node will run after it strips the types may import
// only the package's own files, harmless built-in modules and its own dependencies, and never reaches the
// process, the environment or the network itself. A check that catches mistakes; the sandbox is the boundary.
import { describe, expect, it } from "vitest";
import { checkCode } from "./code.ts";

const FILES = new Set([
  "src/index.ts",
  "src/steps.ts",
  "src/data.json",
  "node_modules/tiny/index.js",
  "node_modules/@scope/lib/index.js",
]);

function codes(source: string, path = "src/index.ts"): string[] {
  return checkCode(path, source, FILES).map((problem) => problem.code);
}

describe("checkCode", () => {
  it("accepts typed code with its own imports, type imports of the SDK and harmless built-ins", () => {
    const source = [
      'import type { PluginContext } from "@obsyd/plugin-sdk";',
      'import { verdict } from "./steps.ts";',
      'import data from "./data.json" with { type: "json" };',
      'import { createHash } from "node:crypto";',
      'import { setTimeout as sleep } from "node:timers/promises";',
      'import tiny from "tiny";',
      'import { lib } from "@scope/lib/sub.js";',
      "const env: { readonly process?: string } = {};",
      "export default async function run(ctx: PluginContext): Promise<void> {",
      "  const label = { process: 1 }.process + env.process;",
      "  await sleep(1); createHash('sha256'); tiny(lib, data, label);",
      "  await ctx.log.step('check', verdict());",
      "}",
    ].join("\n");
    expect(checkCode("src/index.ts", source, FILES)).toEqual([]);
  });

  it.each([
    'import { readFileSync } from "fs";',
    'import { readFile } from "node:fs/promises";',
    'import net from "node:net";',
    'import { exec } from "child_process";',
    'import { Worker } from "node:worker_threads";',
    'import vm from "node:vm";',
    'import { createRequire } from "node:module";',
    'import os from "node:os";',
    'export * from "node:http";',
    'const fs = await import("node:fs");',
    'import x from "data:text/javascript,export default 1";',
  ])("refuses the import: %s", (source) => {
    expect(codes(source)).toEqual(["forbiddenImport"]);
  });

  it("names the line of the problem", () => {
    const [problem] = checkCode("src/index.ts", 'const a = 1;\n\nimport net from "net";', FILES);
    expect(problem).toMatchObject({ code: "forbiddenImport", path: "src/index.ts", line: 3 });
  });

  it("refuses a value import of the SDK: it is not there when the plugin runs", () => {
    expect(codes('import { type PluginRun } from "@obsyd/plugin-sdk";')).toEqual(["sdkValue"]);
    expect(codes('import * as sdk from "@obsyd/plugin-sdk";')).toEqual(["sdkValue"]);
  });

  it("refuses an import outside the folder, a missing file and a dependency not in the package", () => {
    expect(codes('import "../../outside.ts";')).toEqual(["importOutside"]);
    expect(codes('import "/etc/hosts";')).toEqual(["importOutside"]);
    expect(codes('import { a } from "./missing.ts";')).toEqual(["missingImport"]);
    expect(codes('import { a } from "./steps";')).toEqual(["missingImport"]);
    expect(codes('import { a } from "viem";')).toEqual(["missingImport"]);
  });

  it("refuses an import whose module is computed", () => {
    expect(codes("const name = 'fs'; await import(name);")).toEqual(["dynamicImport"]);
    // biome-ignore lint/suspicious/noTemplateCurlyInString: the template literal is the code under test
    expect(codes("await import(`node:${'fs'}`);")).toEqual(["dynamicImport"]);
  });

  it.each([
    "const token = process.env.TOKEN;",
    "const { env } = process;",
    "const p = globalThis.process;",
    'const p = globalThis["process"];',
    "process.exitCode = 1;",
    "const fs = require('fs');",
    "await fetch('https://example.org');",
    "new WebSocket('wss://example.org');",
    "new XMLHttpRequest();",
    "new EventSource('https://example.org');",
    "eval('1');",
  ])("refuses the global: %s", (source) => {
    expect(codes(source)).toEqual(["forbiddenGlobal"]);
  });

  it("refuses syntax Node does not strip and code that does not parse", () => {
    expect(codes("enum Step { Check }")).toEqual(["syntax"]);
    expect(codes("namespace N { export const a = 1; }")).toEqual(["syntax"]);
    expect(codes("const = ;")).toEqual(["syntax"]);
  });

  it("reads plain JavaScript as it is", () => {
    expect(codes('import net from "node:net";', "src/main.mjs")).toEqual(["forbiddenImport"]);
    expect(codes("export const a = 1;", "src/main.js")).toEqual([]);
  });
});
