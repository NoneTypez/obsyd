// The code hash of a plugin package (ADR 0080 p. 6): SHA-256 of the `shasum -a 256` lines of its files in byte
// order of their paths, so the author gets the same hash from one shell command.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { packageHash } from "./hash.ts";

const text = (value: string) => new TextEncoder().encode(value);

// Written by the command of ADR 0080 p. 6 on these three files (macOS shasum 6.02).
// check:secrets-allow: a SHA-256 of public test files, not a key
const VECTOR = "e6f3c1e70d4778c5fa7091fe2cd9b94980e35cf18c879032cfda307d4dc74dd8";

const FILES = [
  { path: "src/index.ts", bytes: text("a\n") },
  { path: "manifest.json", bytes: text("{}\n") },
  { path: "B.md", bytes: text("B") },
];

const hasShasum = spawnSync("shasum", ["--version"]).status === 0;

describe("packageHash", () => {
  it("matches the vector of the documented shell command, whatever the order of the files", () => {
    expect(packageHash(FILES)).toBe(VECTOR);
    expect(packageHash([...FILES].reverse())).toBe(VECTOR);
  });

  it("changes with a byte of a file and with a path", () => {
    expect(packageHash([...FILES.slice(1), { path: "src/index.ts", bytes: text("b\n") }])).not.toBe(
      VECTOR,
    );
    expect(packageHash([...FILES.slice(1), { path: "src/main.ts", bytes: text("a\n") }])).not.toBe(
      VECTOR,
    );
  });

  it.skipIf(!hasShasum)("equals what the shell command prints for a folder", () => {
    const dir = mkdtempSync(join(tmpdir(), "obsyd-hash-"));
    mkdirSync(join(dir, "src", "Z"), { recursive: true });
    const files = [
      { path: "src/Z/x.ts", bytes: text("export {};\n") },
      { path: "src/a.ts", bytes: text("const a = 1;\n") },
      { path: "README.md", bytes: text("# r\n") },
    ];
    for (const file of files) writeFileSync(join(dir, file.path), file.bytes);
    const command =
      "find . -type f ! -path '*/.*' | sed 's|^\\./||' | LC_ALL=C sort | xargs shasum -a 256 | shasum -a 256";
    const printed = execFileSync("sh", ["-c", command], { cwd: dir, encoding: "utf8" });
    expect(packageHash(files)).toBe(printed.split(" ")[0]);
  });
});
