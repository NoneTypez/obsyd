// The whole check of a plugin package (PL06 criteria 1 and 3, ADR 0081) on copies of the template: the clean
// template passes, each broken copy names its problem. `pnpm plugin:check` and the install of PL02 use this.
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { inspectPackage } from "./inspect.ts";
import { MAX_BYTES } from "./rules.ts";

const ROOT = fileURLToPath(new URL("../../../../../", import.meta.url));
const TEMPLATE = join(ROOT, "templates", "plugin");
const EXAMPLE = join(ROOT, "packages", "sidecar", "test", "fixtures", "plugins", "example");
const CLI = fileURLToPath(new URL("./cli.ts", import.meta.url));

function copyOf(source: string): string {
  const dir = join(mkdtempSync(join(tmpdir(), "obsyd-template-")), "plugin");
  cpSync(source, dir, { recursive: true });
  return dir;
}

function edit(dir: string, path: string, change: (text: string) => string): void {
  writeFileSync(join(dir, path), change(readFileSync(join(dir, path), "utf8")));
}

async function codesOf(dir: string): Promise<string[]> {
  return (await inspectPackage(dir)).problems.map((problem) => problem.code);
}

function withLine(line: string): (text: string) => string {
  return (text) => `${line}\n${text}`;
}

describe("inspectPackage", () => {
  it("passes a clean copy of the template, without its hidden SDK types", async () => {
    const report = await inspectPackage(copyOf(TEMPLATE));
    expect(report.problems).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.manifest?.id).toBe("my-plugin");
    expect(report.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(report.files.map((file) => file.path)).toEqual([
      "SPEC.md",
      "manifest.json",
      "src/index.ts",
      "tsconfig.json",
    ]);
    expect(report.hidden).toBe(1);
  });

  it("passes the example written from a filled SPEC.md", async () => {
    const report = await inspectPackage(copyOf(EXAMPLE));
    expect(report.problems).toEqual([]);
    expect(report.manifest?.steps).toEqual(["eligibility", "claim"]);
  });

  it("refuses a package without a manifest, or with one that is not JSON", async () => {
    const missing = copyOf(TEMPLATE);
    rmSync(join(missing, "manifest.json"));
    expect(await codesOf(missing)).toEqual(["manifest"]);
    const broken = copyOf(TEMPLATE);
    edit(broken, "manifest.json", (text) => text.replace("}", ""));
    expect(await codesOf(broken)).toEqual(["manifest"]);
  });

  it("refuses a wrong manifest", async () => {
    const dir = copyOf(TEMPLATE);
    edit(dir, "manifest.json", (text) => text.replace('"sdk": 1', '"sdk": 2'));
    const [problem] = (await inspectPackage(dir)).problems;
    expect(problem).toMatchObject({ code: "manifest", field: "sdk", path: "manifest.json" });
  });

  it.each([
    ['import { readFileSync } from "node:fs";', "forbiddenImport"],
    ['import { connect } from "node:net";', "forbiddenImport"],
    ['import { exec } from "node:child_process";', "forbiddenImport"],
    ["const token = process.env.TOKEN;", "forbiddenGlobal"],
  ])("refuses the template with %s", async (line, code) => {
    const dir = copyOf(TEMPLATE);
    edit(dir, "src/index.ts", withLine(line));
    const report = await inspectPackage(dir);
    expect(report.problems.map((problem) => problem.code)).toEqual([code]);
    expect(report.problems[0]).toMatchObject({ path: "src/index.ts", line: 1 });
    expect(report.ok).toBe(false);
  });

  it("refuses a package over the size limit", async () => {
    const dir = copyOf(TEMPLATE);
    writeFileSync(join(dir, "big.bin"), "");
    truncateSync(join(dir, "big.bin"), MAX_BYTES);
    const report = await inspectPackage(dir);
    expect(report.problems.map((problem) => problem.code)).toEqual(["tooLarge"]);
    expect(report.hash).toBeNull();
  });

  it("does not read the code of dependencies, but counts them", async () => {
    const dir = copyOf(TEMPLATE);
    cpSync(join(EXAMPLE, "src"), join(dir, "node_modules", "dep"), { recursive: true });
    writeFileSync(join(dir, "node_modules", "dep", "fs.js"), 'import "node:fs";\n');
    edit(dir, "src/index.ts", withLine('import "dep/fs.js";'));
    const report = await inspectPackage(dir);
    expect(report.problems).toEqual([]);
    expect(report.unscanned).toBeGreaterThan(0);
  });
});

describe("pnpm plugin:check", () => {
  function check(dir: string) {
    return spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", CLI, dir], {
      encoding: "utf8",
      env: { ...process.env, INIT_CWD: tmpdir() },
    });
  }

  it("prints the package and its hash, and exits 0", async () => {
    const dir = copyOf(TEMPLATE);
    const run = check(dir);
    expect(run.status).toBe(0);
    expect(run.stdout).toContain("my-plugin 0.1.0");
    expect(run.stdout).toContain((await inspectPackage(dir)).hash);
  });

  it("prints each problem with its file and line, and exits 1", () => {
    const dir = copyOf(TEMPLATE);
    edit(dir, "src/index.ts", withLine('import "node:fs";'));
    const run = check(dir);
    expect(run.status).toBe(1);
    expect(run.stdout).toContain("src/index.ts:1");
    expect(run.stdout).toContain("node:fs");
  });

  it("reads a relative folder from where the command was started", () => {
    const dir = copyOf(TEMPLATE);
    const run = spawnSync(process.execPath, [CLI, "plugin"], {
      encoding: "utf8",
      env: { ...process.env, INIT_CWD: join(dir, "..") },
    });
    expect(run.status).toBe(0);
  });

  it("asks for the folder", () => {
    expect(spawnSync(process.execPath, [CLI], { encoding: "utf8" }).status).toBe(2);
  });
});
