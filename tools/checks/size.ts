import { readFileSync } from "node:fs";
import { join } from "node:path";
import { listFiles } from "./files.ts";

// Limits from the project rules: a TS file 300 lines, a component (.tsx) file 150, a Rust file 400.
// The 50-line function limit is enforced by the Biome rule noExcessiveLinesPerFunction.
const LIMITS: ReadonlyArray<readonly [string, number]> = [
  [".tsx", 150],
  [".ts", 300],
  [".rs", 400],
];

// Generated files: nobody writes them, so the limit has nothing to split. tauri-specta writes every command into
// one file; `tests/bindings.rs` keeps it equal to what the core generates (ADR 0036, Q46).
const GENERATED = new Set(["apps/desktop/src/core/bindings.ts"]);

export interface SizeViolation {
  file: string;
  lines: number;
  limit: number;
}

export function limitFor(file: string): number | undefined {
  return LIMITS.find(([extension]) => file.endsWith(extension))?.[1];
}

function countLines(text: string): number {
  if (text === "") return 0;
  return text.endsWith("\n") ? text.split("\n").length - 1 : text.split("\n").length;
}

export function checkSize(root: string): SizeViolation[] {
  const files = listFiles(
    root,
    ".",
    LIMITS.map(([extension]) => extension),
  );
  const violations: SizeViolation[] = [];
  for (const file of files) {
    const limit = limitFor(file);
    if (limit === undefined || GENERATED.has(file)) continue;
    const lines = countLines(readFileSync(join(root, file), "utf8"));
    if (lines > limit) violations.push({ file, lines, limit });
  }
  return violations;
}
