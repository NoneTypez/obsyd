import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// Every table the window draws has a name, so a screen reader can tell tables apart (§7 a11y.mjs 18, Z02). The
// shared `Table` asks for it by its type; this holds the plain `<table>` elements of the modules too.
const SRC = join(import.meta.dirname, "..");

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return entry.name.endsWith(".tsx") && !entry.name.includes(".test.") ? [path] : [];
  });
}

describe("plain tables (Z02)", () => {
  it("each names itself with aria-label or aria-labelledby", () => {
    const unnamed = sources(SRC).flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/<table\b[^>]*>/g)]
        .filter((tag) => !/aria-label(ledby)?=/.test(tag[0]))
        .map(() => relative(SRC, file)),
    );
    expect(unnamed).toEqual([]);
  });
});
