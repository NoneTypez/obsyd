import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { includedPaths, RUST_TRIGGERS, touchesRust } from "./merge-scope.ts";

const ROOT = resolve(import.meta.dirname, "../..");
const CRATE = join(ROOT, "apps/desktop/src-tauri");

function rustFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory())
      return entry.name === "target" || entry.name === "gen" ? [] : rustFiles(path);
    return entry.name.endsWith(".rs") ? [path] : [];
  });
}

/** Every file the core compiles in with `include_str!`/`include_bytes!`, relative to the repository. */
function coreIncludes(): string[] {
  const found = new Set<string>();
  for (const file of rustFiles(CRATE)) {
    for (const included of includedPaths(readFileSync(file, "utf8"))) {
      const base = included.fromManifest ? CRATE : dirname(file);
      found.add(relative(ROOT, join(base, included.path)).split("\\").join("/"));
    }
  }
  return [...found].sort();
}

describe("the Rust part of check:merge", () => {
  it("runs for every file the core includes at compile time", () => {
    const includes = coreIncludes();
    expect(includes).toContain("apps/desktop/src/core/i18n/strings.json");
    expect(includes).toContain("apps/desktop/src/modules/dashboard/layout/widgets.json");
    const outside = includes.filter((path) => !touchesRust([path]));
    expect(outside, "add these to RUST_TRIGGERS in merge-scope.ts").toEqual([]);
  });

  it("reads plain and manifest-relative includes, also over several lines", () => {
    const text = [
      'const A: &str = include_str!("vectors.json");',
      'const B: &[u8] = include_bytes!("../x/y.bin");',
      "const C: &str = include_str!(concat!(",
      '    env!("CARGO_MANIFEST_DIR"),',
      '    "/../src/core/i18n/strings.json"',
      "));",
    ].join("\n");
    expect(includedPaths(text)).toEqual([
      { path: "vectors.json", fromManifest: false },
      { path: "../x/y.bin", fromManifest: false },
      { path: "../src/core/i18n/strings.json", fromManifest: true },
    ]);
  });

  it("is skipped for interface-only changes", () => {
    expect(touchesRust([])).toBe(false);
    expect(
      touchesRust([
        "apps/desktop/src/modules/wallets/WalletsPage.tsx",
        "apps/desktop/src/ui/tokens.css",
        "tools/e2e/wallets.test.ts",
        "package.json",
      ]),
    ).toBe(false);
  });

  it("runs for the core, the sidecar, the lock files and the shared data", () => {
    for (const path of [
      "apps/desktop/src-tauri/src/lib.rs",
      "Cargo.toml",
      "Cargo.lock",
      "pnpm-lock.yaml",
      ".nvmrc",
      "rust-toolchain.toml",
      "packages/sidecar/src/main.ts",
      "packages/plugin-sdk/src/index.ts",
      "templates/plugin/manifest.json",
      "apps/desktop/src/core/bindings.ts",
      "apps/desktop/src/core/i18n/strings.json",
    ]) {
      expect(touchesRust([path]), path).toBe(true);
    }
  });

  it("keeps the list in one place, without duplicates", () => {
    expect(new Set(RUST_TRIGGERS).size).toBe(RUST_TRIGGERS.length);
  });
});
