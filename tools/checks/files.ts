import { existsSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const IGNORED_DIRS = new Set([
  "node_modules",
  "dist",
  "coverage",
  "target",
  ".git",
  ".vite",
  ".impeccable",
  "prototype",
  "docs",
]);

/** Lists files under `dir` (relative to `root`, with "/" separators) that end with one of `extensions`. */
export function listFiles(root: string, dir: string, extensions: string[]): string[] {
  const start = join(root, dir);
  if (!existsSync(start)) return [];
  const found: string[] = [];
  const walk = (current: string): void => {
    for (const name of readdirSync(current)) {
      const full = join(current, name);
      if (statSync(full).isDirectory()) {
        if (!IGNORED_DIRS.has(name)) walk(full);
      } else if (extensions.some((ext) => name.endsWith(ext))) {
        found.push(relative(root, full).split(sep).join("/"));
      }
    }
  };
  walk(start);
  return found.sort();
}
