// The runner of plugin targets (PL02, ADR 0080, 0082): `plugin.run` starts one process in the sandbox of PL01 for
// one target of a run, from the installed version the run is pinned to — whose files are hashed again first — and
// serves its `ctx` calls until it ends. `plugin.abort` aborts every target of a run: the plugin's `ctx.signal`
// fires, its waiting calls are refused, and a process that does not end within the grace is killed. The answer is
// how the target ended; the core moves the item.
import { spawn } from "node:child_process";
import { realpath } from "node:fs/promises";
import { join } from "node:path";
import type { RefusalCode } from "@obsyd/plugin-sdk";
import type { CoreRequest } from "../../core.ts";
import { readFiles } from "../package/files.ts";
import { packageHash } from "../package/hash.ts";
import { checkManifest } from "../package/manifest.ts";
import { BOOT_PATH, sandboxArgs, sandboxEnv } from "../sandbox.ts";
import type { ConsoleLog } from "./console.ts";
import type { ReadBalances } from "./exchange.ts";
import { Target } from "./process.ts";
import type { Installed, TargetSpec } from "./spec.ts";

export type Ending = "done" | "failed" | "stopped" | "crash" | "broken";

export interface Outcome {
  readonly outcome: Ending;
  readonly code: RefusalCode | null;
}

export interface RunnerOptions {
  readonly core: CoreRequest;
  readonly console: ConsoleLog;
  /** The loader (tests may give another). */
  readonly boot?: string;
  /** Test seam: a certificate the plugin's requests trust besides the system ones. */
  readonly ca?: string;
  /** How long an aborted process may take to end before it is killed. */
  readonly graceMs?: number;
  /** Test seam: every line written to or read from a plugin process (PL07: no secret may be in one). */
  readonly tap?: (line: string) => void;
  /** Test seam: the read of an exchange account's balances. */
  readonly readBalances?: ReadBalances;
}

const BROKEN: Outcome = { outcome: "broken", code: null };

/** The installed version of the spec, or null when its files are not the pinned hash or its manifest is bad. */
async function installed(spec: TargetSpec): Promise<Installed | null> {
  const dir = join(spec.root, spec.key, spec.hash);
  const read = await readFiles(dir).catch(() => null);
  if (read === null || read.problems.length > 0 || packageHash(read.files) !== spec.hash)
    return null;
  const file = read.files.find((candidate) => candidate.path === "manifest.json");
  if (file === undefined) return null;
  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(file.bytes).toString("utf8"));
  } catch {
    return null;
  }
  const { manifest } = checkManifest(value, new Set(read.files.map((f) => f.path)));
  return manifest === null || manifest.id !== spec.key ? null : { spec, manifest, dir };
}

export class PluginRunner {
  readonly #options: RunnerOptions;
  readonly #running = new Map<string, Set<Target>>();

  constructor(options: RunnerOptions) {
    this.#options = options;
  }

  async run(spec: TargetSpec): Promise<Outcome> {
    const version = await installed(spec);
    if (version === null) return BROKEN;
    // The permission model compares real paths: a folder behind a link (`/var` on macOS) would be denied.
    const dir = await realpath(version.dir);
    const boot = await realpath(this.#options.boot ?? BOOT_PATH);
    const args = sandboxArgs({ boot, dir, entry: version.manifest.entry });
    const child = spawn(process.execPath, args, {
      env: sandboxEnv(process.platform, process.env),
      stdio: ["pipe", "pipe", "pipe"],
    });
    const target = new Target(child, version, this.#options);
    const of = this.#running.get(spec.runId) ?? new Set<Target>();
    this.#running.set(spec.runId, of.add(target));
    try {
      return await target.ended;
    } finally {
      of.delete(target);
      if (of.size === 0) this.#running.delete(spec.runId);
    }
  }

  /** Aborts every target of the run that is going; returns how many. */
  abort(runId: string): number {
    const targets = [...(this.#running.get(runId) ?? [])];
    for (const target of targets) target.abort();
    return targets.length;
  }
}
