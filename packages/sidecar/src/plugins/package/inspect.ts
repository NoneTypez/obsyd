// The check of a plugin package (PL06, ADR 0081): files, manifest, code and hash in one answer. `pnpm
// plugin:check` prints it; the install of PL02 takes the same report and writes exactly its `files`, so the
// bytes that were checked and hashed are the bytes installed.
import type { PluginManifest } from "@obsyd/plugin-sdk";
import { checkCode } from "./code.ts";
import { readFiles } from "./files.ts";
import { type PackageFile, packageHash } from "./hash.ts";
import { checkManifest } from "./manifest.ts";
import type { Problem } from "./problems.ts";
import { CODE_EXTENSIONS, hasExtension, MAX_MANIFEST_BYTES } from "./rules.ts";

export interface PackageReport {
  /** No problem: the package can be installed as it is. */
  readonly ok: boolean;
  readonly problems: Problem[];
  /** The manifest when it passed its rules. */
  readonly manifest: PluginManifest | null;
  /** The code hash when every file was read; 64 lower-case hex digits. */
  readonly hash: string | null;
  /** In byte order of their paths, hidden ones left out. */
  readonly files: PackageFile[];
  readonly size: number;
  /** Hidden files and folders skipped. */
  readonly hidden: number;
  /** Files of `node_modules`: counted and hashed, their code not read by the rules. */
  readonly unscanned: number;
}

const MANIFEST = "manifest.json";

function decode(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes);
  } catch {
    return null;
  }
}

function manifestOf(files: readonly PackageFile[], paths: ReadonlySet<string>) {
  const file = files.find((candidate) => candidate.path === MANIFEST);
  const refuse = (detail: string) => ({
    manifest: null,
    problems: [{ code: "manifest", path: MANIFEST, detail } satisfies Problem],
  });
  if (file === undefined) return refuse("no manifest.json at the root of the folder");
  if (file.bytes.length > MAX_MANIFEST_BYTES) return refuse(`over ${MAX_MANIFEST_BYTES} bytes`);
  const text = decode(file.bytes);
  if (text === null) return refuse("not UTF-8 text");
  try {
    return checkManifest(JSON.parse(text), paths);
  } catch (error) {
    return refuse(`not JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function codeProblems(files: readonly PackageFile[], paths: ReadonlySet<string>): Problem[] {
  const problems: Problem[] = [];
  for (const file of files) {
    if (file.path.startsWith("node_modules/") || !hasExtension(file.path, CODE_EXTENSIONS))
      continue;
    const text = decode(file.bytes);
    if (text === null) problems.push({ code: "syntax", path: file.path, detail: "not UTF-8 text" });
    else problems.push(...checkCode(file.path, text, paths));
  }
  return problems;
}

/** Reads and checks the plugin package in `dir`. Nothing is written. */
export async function inspectPackage(dir: string): Promise<PackageReport> {
  const read = await readFiles(dir);
  const paths = new Set(read.files.map((file) => file.path));
  const whole = read.problems.length === 0;
  const manifest = whole ? manifestOf(read.files, paths) : { manifest: null, problems: [] };
  const problems = [...read.problems, ...manifest.problems];
  if (whole) problems.push(...codeProblems(read.files, paths));
  return {
    ok: problems.length === 0,
    problems,
    manifest: manifest.manifest,
    hash: whole ? packageHash(read.files) : null,
    files: read.files,
    size: read.size,
    hidden: read.hidden,
    unscanned: read.files.filter((file) => file.path.startsWith("node_modules/")).length,
  };
}
