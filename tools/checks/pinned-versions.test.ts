import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

const DEP_FIELDS = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
] as const;

// Exact "1.2.3" or "1.2.3-rc.29"; the workspace protocol is allowed for local packages.
const EXACT = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
const WORKSPACE = /^workspace:\*$/;

interface Manifest {
  name?: string;
  packageManager?: string;
  [field: string]: unknown;
}

function manifestPaths(): string[] {
  const paths = [join(root, "package.json")];
  for (const group of ["apps", "packages"]) {
    const dir = join(root, group);
    if (!existsSync(dir)) continue;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const file = join(dir, entry.name, "package.json");
      if (entry.isDirectory() && existsSync(file)) paths.push(file);
    }
  }
  return paths;
}

function read(path: string): Manifest {
  return JSON.parse(readFileSync(path, "utf8")) as Manifest;
}

describe("pinned versions", () => {
  for (const path of manifestPaths()) {
    const manifest = read(path);
    const label = path.slice(root.length + 1);

    it(`${label}: every dependency is pinned to an exact version`, () => {
      const loose: string[] = [];
      for (const field of DEP_FIELDS) {
        const deps = (manifest[field] ?? {}) as Record<string, string>;
        for (const [name, range] of Object.entries(deps)) {
          if (!EXACT.test(range) && !WORKSPACE.test(range)) {
            loose.push(`${field}: ${name}@${range}`);
          }
        }
      }
      expect(loose).toEqual([]);
    });
  }

  it("the root manifest pins the package manager exactly", () => {
    expect(read(join(root, "package.json")).packageManager).toMatch(/^pnpm@\d+\.\d+\.\d+$/);
  });
});
