// The files of a plugin package (PL06, ADR 0080 p. 5). Only regular files are taken: a link, a hard link or a
// device refuses the package. Each file is opened once without following links and checked on its open handle,
// so it cannot be swapped between the check and the read; its bytes are what the hash and the install use.
import { constants, type Dirent } from "node:fs";
import { type FileHandle, open, readdir } from "node:fs/promises";
import { join } from "node:path";
import { byPathBytes, type PackageFile } from "./hash.ts";
import type { Problem, ProblemCode } from "./problems.ts";
import { MAX_BYTES, MAX_FILES, NAME } from "./rules.ts";

export interface ReadFiles {
  /** In byte order of their paths. */
  readonly files: PackageFile[];
  /** Hidden files and folders skipped (a name that starts with `.`): neither installed nor hashed. */
  readonly hidden: number;
  readonly size: number;
  readonly problems: Problem[];
}

// O_NOFOLLOW is a POSIX flag; Windows has none, and there the type of the open file is checked on its handle.
const OPEN_FLAGS = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0);

class Walk {
  readonly files: PackageFile[] = [];
  readonly problems: Problem[] = [];
  hidden = 0;
  size = 0;
  stopped = false;

  refuse(code: ProblemCode, path: string | undefined, detail: string): void {
    this.problems.push(path === undefined ? { code, detail } : { code, path, detail });
  }

  stop(code: ProblemCode, path: string, detail: string): void {
    this.refuse(code, path, detail);
    this.stopped = true;
  }
}

/** Paths that differ only in case from an earlier path (in byte order): one file on macOS and Windows. */
export function caseClashes(paths: readonly string[]): string[] {
  const seen = new Set<string>();
  const clashes: string[] = [];
  for (const path of [...paths].sort((a, b) => byPathBytes({ path: a }, { path: b }))) {
    const folded = path.toLowerCase();
    if (seen.has(folded)) clashes.push(path);
    seen.add(folded);
  }
  return clashes;
}

async function entriesOf(walk: Walk, dir: string, rel: string | undefined): Promise<Dirent[]> {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    return entries.sort((a, b) => byPathBytes({ path: a.name }, { path: b.name }));
  } catch {
    walk.refuse(
      "unreadable",
      rel,
      rel === undefined ? "the folder cannot be read" : "cannot be read",
    );
    return [];
  }
}

async function readHandle(walk: Walk, handle: FileHandle, rel: string): Promise<void> {
  const stat = await handle.stat();
  if (!stat.isFile()) return walk.refuse("notFile", rel, "not a regular file");
  if (stat.nlink > 1) return walk.refuse("hardLink", rel, "a hard link: the file has another name");
  if (walk.size + stat.size > MAX_BYTES)
    return walk.stop("tooLarge", rel, `over ${MAX_BYTES} bytes`);
  const bytes = new Uint8Array(await handle.readFile());
  walk.size += bytes.length;
  if (walk.size > MAX_BYTES) return walk.stop("tooLarge", rel, `over ${MAX_BYTES} bytes`);
  walk.files.push({ path: rel, bytes });
}

async function readOne(walk: Walk, full: string, rel: string): Promise<void> {
  if (walk.files.length >= MAX_FILES)
    return walk.stop("tooManyFiles", rel, `over ${MAX_FILES} files`);
  let handle: FileHandle;
  try {
    handle = await open(full, OPEN_FLAGS);
  } catch (error) {
    const link = (error as NodeJS.ErrnoException).code === "ELOOP";
    return walk.refuse(link ? "link" : "unreadable", rel, link ? "a link" : "cannot be read");
  }
  try {
    await readHandle(walk, handle, rel);
  } finally {
    await handle.close();
  }
}

async function walkFolder(walk: Walk, dir: string, rel: string | undefined): Promise<void> {
  for (const entry of await entriesOf(walk, dir, rel)) {
    if (walk.stopped) return;
    const path = rel === undefined ? entry.name : `${rel}/${entry.name}`;
    const full = join(dir, entry.name);
    if (entry.name.startsWith(".")) walk.hidden += 1;
    else if (!NAME.test(entry.name)) walk.refuse("badName", path, "use only A-Z a-z 0-9 . _ -");
    else if (entry.isSymbolicLink()) walk.refuse("link", path, "a symbolic link");
    else if (entry.isDirectory()) await walkFolder(walk, full, path);
    else if (entry.isFile()) await readOne(walk, full, path);
    else walk.refuse("notFile", path, "not a regular file");
  }
}

/** Reads the package in `dir`: every regular file once, hidden ones skipped, within the limits. */
export async function readFiles(dir: string): Promise<ReadFiles> {
  const walk = new Walk();
  await walkFolder(walk, dir, undefined);
  for (const path of caseClashes(walk.files.map((file) => file.path))) {
    walk.refuse("caseClash", path, "another file has this path in another case");
  }
  const files = walk.files.sort(byPathBytes);
  return { files, hidden: walk.hidden, size: walk.size, problems: walk.problems };
}
