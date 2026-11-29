// The runner of plugin targets (PL02, ADR 0080, 0082): `plugin.run` starts one process in the sandbox of PL01 for
// one target of a run, from the installed version the run is pinned to — whose files are hashed again first — and
// serves its `ctx` calls until it ends. `plugin.abort` aborts every target of a run: the plugin's `ctx.signal`
// fires, its waiting calls are refused, and a process that does not end within the grace is killed. The answer is
// how the target ended; the core moves the item. `adapter.call` runs one operation of an exchange adapter (E09)
// the same way, outside any run, and answers the adapter's value. A target whose manifest requests the browser gets
// the profile's browser (PL03) for its calls, given back when the target ends.
import { spawn } from "node:child_process";
import { realpath } from "node:fs/promises";
import { join } from "node:path";
import type { RefusalCode } from "@obsyd/plugin-sdk";
import type { CoreRequest } from "../../core.ts";
import type { ProxySpec } from "../../proxy/tunnel.ts";
import { BrowserPool } from "../browser/pool.ts";
import { browserOfTarget, testTrust } from "../browser/target.ts";
import { readFiles } from "../package/files.ts";
import { packageHash } from "../package/hash.ts";
import { checkManifest } from "../package/manifest.ts";
import { BOOT_PATH, sandboxArgs, sandboxEnv } from "../sandbox.ts";
import { ADAPTER_DEADLINE_MS, type AdapterCallSpec, serveAdapter } from "./adapter.ts";
import { dispatch } from "./calls.ts";
import type { ConsoleLog } from "./console.ts";
import type { ReadBalances } from "./exchange.ts";
import { type ProcessPlan, Target } from "./process.ts";
import type { Installed, TargetSpec } from "./spec.ts";

export type Ending = "done" | "failed" | "stopped" | "crash" | "broken";

export interface Outcome {
  readonly outcome: Ending;
  readonly code: RefusalCode | null;
}

/** How an adapter's operation ended and what it answered (null unless done). */
export interface AdapterOutcome extends Outcome {
  readonly value: unknown;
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
  /** Test seam: the way an adapter's requests reach its host (a forwarding proxy to the loopback). */
  readonly adapterVia?: ProxySpec;
  /** The browsers of profiles (PL03); the runner makes its own when absent. */
  readonly browsers?: BrowserPool;
}

const BROKEN: Outcome = { outcome: "broken", code: null };

type Place = Pick<TargetSpec, "root" | "key" | "hash">;

/** The installed version at a place, or null when its files are not the pinned hash or its manifest is bad. */
async function installedAt(place: Place): Promise<Omit<Installed, "spec"> | null> {
  const dir = join(place.root, place.key, place.hash);
  const read = await readFiles(dir).catch(() => null);
  if (read === null || read.problems.length > 0 || packageHash(read.files) !== place.hash)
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
  return manifest === null || manifest.id !== place.key ? null : { manifest, dir };
}

export class PluginRunner {
  readonly #options: RunnerOptions;
  readonly #running = new Map<string, Set<Target>>();
  readonly #browsers: BrowserPool;

  constructor(options: RunnerOptions) {
    this.#options = options;
    this.#browsers = options.browsers ?? new BrowserPool({ trust: testTrust(), ca: options.ca });
  }

  async #start(version: Omit<Installed, "spec">, plan: ProcessPlan): Promise<Target> {
    // The permission model compares real paths: a folder behind a link (`/var` on macOS) would be denied.
    const dir = await realpath(version.dir);
    const boot = await realpath(this.#options.boot ?? BOOT_PATH);
    const args = sandboxArgs({ boot, dir, entry: version.manifest.entry });
    const child = spawn(process.execPath, args, {
      env: sandboxEnv(process.platform, process.env),
      stdio: ["pipe", "pipe", "pipe"],
    });
    return new Target(child, plan, this.#options);
  }

  async run(spec: TargetSpec): Promise<Outcome> {
    const found = await installedAt(spec);
    if (found === null) return BROKEN;
    const version: Installed = { ...found, spec };
    const { core, ca, readBalances } = this.#options;
    const { target: who, accounts, mode } = spec;
    const browser = browserOfTarget(spec, version.manifest, this.#browsers, core);
    const target = await this.#start(version, {
      start: { target: who, accounts, mode },
      deadlineMs: spec.deadlineMs,
      log: (text) => this.#options.console.add(spec.runId, spec.itemId, text),
      serve: (method, params, signal) =>
        dispatch(method, params, { ...version, signal, core, ca, readBalances, browser }),
    });
    const of = this.#running.get(spec.runId) ?? new Set<Target>();
    this.#running.set(spec.runId, of.add(target));
    try {
      return await target.ended;
    } finally {
      await browser?.dispose();
      of.delete(target);
      if (of.size === 0) this.#running.delete(spec.runId);
    }
  }

  /** One operation of an exchange adapter: only a version whose manifest is an adapter's runs. */
  async call(spec: AdapterCallSpec): Promise<AdapterOutcome> {
    const version = await installedAt(spec);
    if (version === null || version.manifest.kind !== "adapter") return { ...BROKEN, value: null };
    const { core, ca, adapterVia } = this.#options;
    const via = spec.via ?? adapterVia;
    const scope = { callId: spec.callId, manifest: version.manifest, core, ca, via };
    const target = await this.#start(version, {
      start: { operation: spec.operation },
      deadlineMs: Date.now() + ADAPTER_DEADLINE_MS,
      log: () => undefined,
      serve: (method, params, signal) => serveAdapter(method, params, signal, scope),
    });
    const outcome = await target.ended;
    return { ...outcome, value: outcome.outcome === "done" ? target.value : null };
  }

  /** Aborts every target of the run that is going; returns how many. */
  abort(runId: string): number {
    const targets = [...(this.#running.get(runId) ?? [])];
    for (const target of targets) target.abort();
    return targets.length;
  }
}
