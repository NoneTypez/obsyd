import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkTokens } from "./tokens-run.ts";

function project(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "obsyd-tokens-"));
  for (const [path, body] of Object.entries(files)) {
    const full = join(root, path);
    mkdirSync(join(full, ".."), { recursive: true });
    writeFileSync(full, body);
  }
  return root;
}

describe("checkTokens", () => {
  it("reports a hex color and a magic px value with file and line", () => {
    const root = project({
      "apps/desktop/src/ui/Card.module.css": ".a {\n  color: #fff;\n  width: 13px;\n}\n",
    });
    const found = checkTokens(root);
    expect(found.map((v) => `${v.file}:${v.line} ${v.text}`)).toEqual([
      "apps/desktop/src/ui/Card.module.css:2 #fff",
      "apps/desktop/src/ui/Card.module.css:3 13px",
    ]);
  });

  it("does not look inside tokens.css", () => {
    const root = project({ "apps/desktop/src/ui/tokens.css": ":root { --x: #fff; --y: 13px; }\n" });
    expect(checkTokens(root)).toEqual([]);
  });

  it("does not look inside test files", () => {
    const root = project({ "apps/desktop/src/ui/Card.test.tsx": 'const w = "13px";\n' });
    expect(checkTokens(root)).toEqual([]);
  });

  it("checks TypeScript sources too", () => {
    const root = project({
      "apps/desktop/src/ui/Card.tsx": 'export const c = { color: "#ff0000" };\n',
    });
    expect(checkTokens(root)).toHaveLength(1);
  });

  it("passes a clean tree with the allowed exceptions", () => {
    const root = project({
      "apps/desktop/src/ui/Card.module.css": ".a { height: 100vh; z-index: 1; margin: 0; }\n",
    });
    expect(checkTokens(root)).toEqual([]);
  });
});
