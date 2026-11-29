// The files of a plugin package (PL06, ADR 0080 p. 5): regular files only, hidden ones skipped, portable names,
// at most 2000 files and 20 MiB. Each file is opened once, and its bytes are what the check and the hash see.
import {
  linkSync,
  mkdirSync,
  mkdtempSync,
  symlinkSync,
  truncateSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { caseClashes, readFiles } from "./files.ts";
import { MAX_BYTES, MAX_FILES } from "./rules.ts";

function folder(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "obsyd-package-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}

async function codesOf(dir: string): Promise<string[]> {
  return (await readFiles(dir)).problems.map((problem) => problem.code);
}

describe("readFiles", () => {
  it("reads every regular file once, with / paths in byte order, and skips hidden ones", async () => {
    const dir = folder({
      "src/b.ts": "b",
      "src/a.ts": "a",
      "B.md": "B",
      "manifest.json": "{}",
      ".git/config": "x",
      ".DS_Store": "x",
      "src/.cache/x": "x",
    });
    const read = await readFiles(dir);
    expect(read.problems).toEqual([]);
    expect(read.files.map((file) => file.path)).toEqual([
      "B.md",
      "manifest.json",
      "src/a.ts",
      "src/b.ts",
    ]);
    expect(new TextDecoder().decode(read.files[2]?.bytes)).toBe("a");
    expect(read.hidden).toBe(3);
    expect(read.size).toBe(5);
  });

  it.skipIf(process.platform === "win32")(
    "refuses a symbolic link to a file or a folder",
    async () => {
      const dir = folder({ "manifest.json": "{}" });
      symlinkSync("/etc/hosts", join(dir, "hosts.ts"));
      symlinkSync("/etc", join(dir, "etc"));
      expect(await codesOf(dir)).toEqual(["link", "link"]);
    },
  );

  it("refuses a hard link", async () => {
    const dir = folder({ "manifest.json": "{}" });
    const outside = folder({ "x.ts": "x" });
    linkSync(join(outside, "x.ts"), join(dir, "x.ts"));
    expect(await codesOf(dir)).toEqual(["hardLink"]);
  });

  it.each(["a b.ts", "ä.ts", "x?.ts", "a:b.ts"])("refuses the name %s", async (name) => {
    if (process.platform === "win32" && /[?:]/.test(name)) return;
    expect(await codesOf(folder({ [name]: "x" }))).toEqual(["badName"]);
  });

  it("finds paths that differ only in case (one file on macOS and Windows)", () => {
    expect(caseClashes(["src/A.ts", "src/a.ts", "Src/b.ts", "src/b.ts", "c.ts"])).toEqual([
      "src/a.ts",
      "src/b.ts",
    ]);
  });

  // Writing and reading back MAX_FILES + 1 files takes longer than the default 5 s on a loaded CI runner.
  it("refuses more than the file limit", { timeout: 30_000 }, async () => {
    const files = Object.fromEntries(
      Array.from({ length: MAX_FILES + 1 }, (_, i) => [`f/${i}.txt`, ""]),
    );
    expect(await codesOf(folder(files))).toEqual(["tooManyFiles"]);
  });

  it("refuses more than the size limit without reading the rest", async () => {
    const dir = folder({ "a.bin": "", "b.txt": "b" });
    truncateSync(join(dir, "a.bin"), MAX_BYTES);
    expect(await codesOf(dir)).toEqual(["tooLarge"]);
  });

  it("reads a package of exactly the size limit", async () => {
    const dir = folder({ "a.bin": "" });
    truncateSync(join(dir, "a.bin"), MAX_BYTES);
    expect(await codesOf(dir)).toEqual([]);
  });

  it("refuses a folder that is not there", async () => {
    expect(await codesOf(join(tmpdir(), "obsyd-no-such-package"))).toEqual(["unreadable"]);
  });
});
