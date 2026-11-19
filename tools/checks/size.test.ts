import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkSize, limitFor } from "./size.ts";

function project(files: Record<string, number>): string {
  const root = mkdtempSync(join(tmpdir(), "obsyd-size-"));
  for (const [path, lines] of Object.entries(files)) {
    const full = join(root, path);
    mkdirSync(join(full, ".."), { recursive: true });
    writeFileSync(full, "x\n".repeat(lines));
  }
  return root;
}

describe("limitFor", () => {
  it("allows 300 lines for .ts, 150 for .tsx and 400 for .rs", () => {
    expect(limitFor("a/b.ts")).toBe(300);
    expect(limitFor("a/B.tsx")).toBe(150);
    expect(limitFor("src-tauri/src/lib.rs")).toBe(400);
  });

  it("has no limit for other files", () => {
    expect(limitFor("a/b.css")).toBeUndefined();
  });
});

describe("checkSize", () => {
  it("fails on a TypeScript file of 301 lines and passes 300", () => {
    const root = project({
      "apps/desktop/src/core/long.ts": 301,
      "apps/desktop/src/core/ok.ts": 300,
    });
    expect(checkSize(root)).toEqual([
      { file: "apps/desktop/src/core/long.ts", lines: 301, limit: 300 },
    ]);
  });

  it("fails on a component file of 151 lines", () => {
    expect(checkSize(project({ "apps/desktop/src/ui/Big.tsx": 151 }))).toHaveLength(1);
  });

  it("fails on a Rust file of 401 lines", () => {
    const found = checkSize(project({ "apps/desktop/src-tauri/src/lib.rs": 401 }));
    expect(found).toEqual([{ file: "apps/desktop/src-tauri/src/lib.rs", lines: 401, limit: 400 }]);
  });

  it("does not count the trailing newline as a line", () => {
    expect(checkSize(project({ "packages/sidecar/src/index.ts": 300 }))).toEqual([]);
  });

  it("skips the generated bindings and nothing else of the same folder", () => {
    const root = project({
      "apps/desktop/src/core/bindings.ts": 999,
      "apps/desktop/src/core/other.ts": 301,
    });
    expect(checkSize(root)).toEqual([
      { file: "apps/desktop/src/core/other.ts", lines: 301, limit: 300 },
    ]);
  });

  it("skips dependencies, build output and the frozen prototype", () => {
    const root = project({
      "node_modules/pkg/index.ts": 999,
      "apps/desktop/dist/out.ts": 999,
      "prototype/big.ts": 999,
    });
    expect(checkSize(root)).toEqual([]);
  });
});
