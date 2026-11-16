import { readFileSync } from "node:fs";
import { join } from "node:path";
import { listFiles } from "./files.ts";
import { findViolations, type Literal, scanSource } from "./tokens.ts";

const SOURCE_DIR = "apps/desktop/src";
const TOKENS_FILE = `${SOURCE_DIR}/ui/tokens.css`;

/** Scans the interface sources (not tokens.css, not tests) and returns the violations. */
export function checkTokens(root: string): Literal[] {
  const files = listFiles(root, SOURCE_DIR, [".css", ".ts", ".tsx"]).filter(
    (file) => file !== TOKENS_FILE && !/\.test\.tsx?$/.test(file),
  );
  return files.flatMap((file) =>
    findViolations(scanSource(file, readFileSync(join(root, file), "utf8"))),
  );
}
