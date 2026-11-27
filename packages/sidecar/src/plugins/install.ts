// The install of a plugin (PL02, ADR 0082): `plugin.install`, `plugin.remove` and (PL04) `plugin.inspect` of
// protocol v1. The core chose the folder with the system dialog and keeps its path; it names the folder of installed
// plugins (`root`). The package check of PL06 reads each file once; exactly those bytes go into a hidden folder of
// the plugin, which is renamed to `<root>/<id>/<hash>/` at the end, so a half-written version never has a hash name.
// Files are read-only. `plugin.inspect` is the same check, written nowhere, for the window to show before the trust.
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { chmod, mkdir, readdir, rename, rm, rmdir, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join } from "node:path";
import type { PluginManifest } from "@obsyd/plugin-sdk";
import { ErrorCode, type Handler, RpcFailure } from "../rpc.ts";
import { readFiles } from "./package/files.ts";
import { type PackageFile, packageHash } from "./package/hash.ts";
import { inspectPackage } from "./package/inspect.ts";
import type { Problem } from "./package/problems.ts";

const KEY = /^[a-z0-9][a-z0-9-]{0,63}$/;
const HASH = /^[0-9a-f]{64}$/;
const ANY_CASE_HASH = /^[0-9a-fA-F]{1,64}$/;

export interface InstallRequest {
  readonly source: string;
  readonly root: string;
  /** The hash the person expects: compared whole, in either case. */
  readonly expectedHash?: string;
}

export type InstallResult =
  | {
      readonly ok: true;
      readonly manifest: PluginManifest;
      readonly hash: string;
      readonly files: number;
      readonly size: number;
    }
  | { readonly ok: false; readonly problems: Problem[] };

const invalid = () => new RpcFailure(ErrorCode.InvalidParams);

/** The hash of an installed folder, read the way the check reads a package; null when it cannot be read whole. */
export async function installedHash(dir: string): Promise<string | null> {
  const read = await readFiles(dir);
  return read.problems.length === 0 ? packageHash(read.files) : null;
}

/** Makes a version folder writable again, so it can be removed. */
async function unlock(dir: string): Promise<void> {
  await chmod(dir, 0o755);
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) await unlock(path);
    else await chmod(path, 0o644);
  }
}

async function removeTree(dir: string): Promise<void> {
  if (!existsSync(dir)) return;
  await unlock(dir);
  await rm(dir, { recursive: true, force: true });
}

/** Folders deepest first, so each is locked after everything in it. */
function foldersOf(files: readonly PackageFile[]): string[] {
  const folders = new Set<string>();
  for (const file of files) {
    for (let dir = dirname(file.path); dir !== "."; dir = dirname(dir)) folders.add(dir);
  }
  return [...folders].sort((a, b) => b.split("/").length - a.split("/").length);
}

async function writeVersion(files: readonly PackageFile[], target: string): Promise<void> {
  const temp = join(dirname(target), `.tmp-${randomUUID()}`);
  await mkdir(temp, { recursive: true });
  try {
    for (const file of files) {
      const path = join(temp, ...file.path.split("/"));
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, file.bytes, { flag: "wx", mode: 0o444 });
      await chmod(path, 0o444);
    }
    for (const folder of foldersOf(files)) await chmod(join(temp, ...folder.split("/")), 0o555);
    await chmod(temp, 0o555);
    await rename(temp, target);
  } catch (error) {
    await removeTree(temp);
    throw error;
  }
}

function mismatch(expected: string | undefined, hash: string): Problem[] {
  if (expected === undefined || expected.toLowerCase() === hash) return [];
  return [{ code: "hashMismatch", detail: "the code hash is not the expected one" }];
}

export interface InspectRequest {
  readonly source: string;
  readonly expectedHash?: string;
}

/** What an install of the folder would write, written nowhere (PL04: the check before the person trusts the code).
 * A mismatch keeps the computed hash beside it, so the window can show both. */
export interface InspectResult {
  readonly ok: boolean;
  readonly problems: Problem[];
  readonly manifest: PluginManifest | null;
  readonly hash: string | null;
  readonly files: number;
  readonly size: number;
}

function expectedOf(expected: string | undefined): string | undefined {
  if (expected !== undefined && !ANY_CASE_HASH.test(expected)) throw invalid();
  return expected;
}

export async function inspectForInstall(request: InspectRequest): Promise<InspectResult> {
  if (!isAbsolute(request.source)) throw invalid();
  const expected = expectedOf(request.expectedHash);
  const report = await inspectPackage(request.source);
  const problems =
    report.ok && report.hash !== null ? mismatch(expected, report.hash) : report.problems;
  const ok = report.ok && problems.length === 0;
  return {
    ok,
    problems,
    manifest: ok ? report.manifest : null,
    hash: report.hash,
    files: report.files.length,
    size: report.size,
  };
}

export async function installPackage(request: InstallRequest): Promise<InstallResult> {
  if (!isAbsolute(request.source) || !isAbsolute(request.root)) throw invalid();
  const expected = expectedOf(request.expectedHash);
  const report = await inspectPackage(request.source);
  if (!report.ok || report.manifest === null || report.hash === null) {
    return { ok: false, problems: report.problems };
  }
  const problems = mismatch(expected, report.hash);
  if (problems.length > 0) return { ok: false, problems };
  const target = join(request.root, report.manifest.id, report.hash);
  if (existsSync(target) && (await installedHash(target)) !== report.hash) await removeTree(target);
  if (!existsSync(target)) {
    await mkdir(dirname(target), { recursive: true });
    await writeVersion(report.files, target);
  }
  return {
    ok: true,
    manifest: report.manifest,
    hash: report.hash,
    files: report.files.length,
    size: report.size,
  };
}

export interface RemoveRequest {
  readonly root: string;
  readonly key: string;
  readonly hash: string;
}

/** Removes one installed version; true when there was one. The plugin's folder goes once it holds nothing. */
export async function removeVersion(request: RemoveRequest): Promise<boolean> {
  const { root, key, hash } = request;
  if (!isAbsolute(root) || !KEY.test(key) || !HASH.test(hash)) throw invalid();
  const target = join(root, key, hash);
  if (!existsSync(target) || !(await stat(target)).isDirectory()) return false;
  await removeTree(target);
  const left = await readdir(join(root, key));
  if (left.length === 0) await rmdir(join(root, key));
  return true;
}

function fields(params: unknown): Record<string, unknown> {
  if (typeof params !== "object" || params === null) throw invalid();
  return params as Record<string, unknown>;
}

function text(value: unknown): string {
  if (typeof value !== "string") throw invalid();
  return value;
}

export function installHandlers(): Record<string, Handler> {
  return {
    "plugin.install": (params) => {
      const p = fields(params);
      const expected = p.expectedHash === undefined ? undefined : text(p.expectedHash);
      return installPackage({
        source: text(p.source),
        root: text(p.root),
        ...(expected === undefined ? {} : { expectedHash: expected }),
      });
    },
    "plugin.inspect": (params) => {
      const p = fields(params);
      const expected = p.expectedHash === undefined ? undefined : text(p.expectedHash);
      return inspectForInstall({
        source: text(p.source),
        ...(expected === undefined ? {} : { expectedHash: expected }),
      });
    },
    "plugin.remove": async (params) => {
      const p = fields(params);
      const removed = await removeVersion({
        root: text(p.root),
        key: text(p.key),
        hash: text(p.hash),
      });
      return { removed };
    },
  };
}
