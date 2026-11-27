import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cruise } from "dependency-cruiser";
import extractDepcruiseOptions from "dependency-cruiser/config-utl/extract-depcruise-options";
import { describe, expect, it } from "vitest";

const CONFIG = join(dirname(fileURLToPath(import.meta.url)), "..", "..", ".dependency-cruiser.cjs");
const UI = "apps/desktop/src";

/** Builds a throwaway tree (path -> source), cruises it with the real config, returns rule names. */
async function violations(files: Record<string, string>): Promise<string[]> {
  // realpath: on macOS the temp dir is a symlink, which confuses dependency-cruiser paths.
  const root = realpathSync(mkdtempSync(join(tmpdir(), "obsyd-deps-")));
  for (const dir of ["apps", "packages"]) mkdirSync(join(root, dir));
  for (const [path, source] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), source);
  }
  const options = await extractDepcruiseOptions(CONFIG);
  const result = await cruise(["apps", "packages"], { ...options, baseDir: root, validate: true });
  const output = result.output;
  if (typeof output === "string") throw new Error("expected the object output");
  return output.summary.violations.map((v) => v.rule.name).sort();
}

const target = "export const y = 1;\n";
const importing = (path: string) => `import { y } from "${path}";\nexport const x: number = y;\n`;

describe("module boundaries", () => {
  it("forbids a module importing another module", async () => {
    const found = await violations({
      [`${UI}/modules/wallets/a.ts`]: importing("../profiles/b"),
      [`${UI}/modules/profiles/b.ts`]: target,
    });
    expect(found).toContain("modules-do-not-import-modules");
  });

  it("allows a module to import core, ui and its own files", async () => {
    const found = await violations({
      [`${UI}/modules/wallets/a.ts`]: `import "../../core/c";\nimport "../../ui/u";\nimport "./own";\n`,
      [`${UI}/modules/wallets/own.ts`]: target,
      [`${UI}/core/c.ts`]: target,
      [`${UI}/ui/u.ts`]: target,
    });
    expect(found).toEqual([]);
  });

  it("forbids a module importing the app shell", async () => {
    const found = await violations({
      [`${UI}/modules/wallets/a.ts`]: importing("../../app/shell"),
      [`${UI}/app/shell.ts`]: target,
    });
    expect(found).toContain("modules-import-only-core-and-ui");
  });
});

describe("layer boundaries", () => {
  it.each([
    ["core", "ui", "core-does-not-import-upper-layers"],
    ["core", "modules/wallets", "core-does-not-import-upper-layers"],
    ["core", "app", "core-does-not-import-upper-layers"],
    ["ui", "modules/wallets", "ui-does-not-import-upper-layers"],
    ["ui", "app", "ui-does-not-import-upper-layers"],
  ])("forbids %s importing %s", async (from, to, rule) => {
    const found = await violations({
      [`${UI}/${from}/a.ts`]: importing(`../${to}/b`),
      [`${UI}/${to}/b.ts`]: target,
    });
    expect(found).toContain(rule);
  });

  it("allows app to import modules, core and ui", async () => {
    const found = await violations({
      [`${UI}/app/a.ts`]: `import "../modules/wallets/b";\nimport "../core/c";\nimport "../ui/u";\n`,
      [`${UI}/modules/wallets/b.ts`]: target,
      [`${UI}/core/c.ts`]: target,
      [`${UI}/ui/u.ts`]: target,
    });
    expect(found).toEqual([]);
  });
});

describe("package boundaries", () => {
  it("forbids the interface importing the sidecar", async () => {
    const found = await violations({
      [`${UI}/core/a.ts`]: importing("../../../../packages/sidecar/src/index"),
      "packages/sidecar/src/index.ts": target,
    });
    expect(found).toContain("interface-does-not-import-sidecar");
  });

  it("forbids the sidecar importing the interface", async () => {
    const found = await violations({
      "packages/sidecar/src/a.ts": importing("../../../apps/desktop/src/core/c"),
      [`${UI}/core/c.ts`]: target,
    });
    expect(found).toContain("sidecar-does-not-import-interface");
  });

  it("forbids the plugin SDK importing anything but types", async () => {
    const found = await violations({
      "packages/plugin-sdk/src/a.ts": importing("../../sidecar/src/index"),
      "packages/sidecar/src/index.ts": target,
    });
    expect(found).toContain("plugin-sdk-imports-only-types");
  });

  it.each([
    ["a Node module", 'import { readFileSync } from "node:fs";\nexport const r = readFileSync;\n'],
    [
      "a Node module without the prefix",
      'import { connect } from "net";\nexport const c = connect;\n',
    ],
    ["an npm package", 'import { parse } from "picomatch";\nexport const p = parse;\n'],
    ["a module for its side effects", 'import "node:http";\n'],
  ])("forbids the plugin SDK importing %s (PL01)", async (_what, source) => {
    const found = await violations({ "packages/plugin-sdk/src/a.ts": source });
    expect(found).toContain("plugin-sdk-imports-only-types");
  });

  it("lets the plugin SDK import types from other packages", async () => {
    const found = await violations({
      "packages/plugin-sdk/src/a.ts": `import type { T } from "../../sidecar/src/b";\nexport type U = T;\n`,
      "packages/sidecar/src/b.ts": "export type T = string;\n",
    });
    expect(found).toEqual([]);
  });

  it("lets the plugin SDK import types from its own files", async () => {
    const found = await violations({
      "packages/plugin-sdk/src/a.ts": `import type { T } from "./b";\nexport type U = T;\n`,
      "packages/plugin-sdk/src/b.ts": "export type T = string;\n",
    });
    expect(found).toEqual([]);
  });
});

describe("the Tauri boundary", () => {
  const tauri = `import { invoke } from "@tauri-apps/api/core";\nexport const x = invoke;\n`;

  it.each(["app/a.ts", "ui/a.ts", "core/a.ts", "modules/wallets/a.ts"])(
    "forbids %s calling Tauri directly",
    async (file) => {
      const found = await violations({ [`${UI}/${file}`]: tauri });
      expect(found).toContain("tauri-only-through-the-bridge");
    },
  );

  it.each(["core/bridge/a.ts", "core/bindings.ts"])("allows %s to import Tauri", async (file) => {
    const found = await violations({ [`${UI}/${file}`]: tauri });
    expect(found).toEqual([]);
  });
});
