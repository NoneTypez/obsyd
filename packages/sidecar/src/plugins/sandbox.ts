// How a plugin process is started (PL01, ADR 0080): the permission model of Node with nothing allowed but
// reading the loader's folder and the plugin's installed folder, no code from strings, a memory cap and an empty
// environment. The runner of PL02 starts `process.execPath` (the bundled Node 26) with these arguments.
import { existsSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * The loader that hides what the permission model leaves open, then runs the plugin with `ctx` (PL02). From source
 * it is `loader/boot.ts`; the built sidecar has it as one file in `plugin-loader/` beside `sidecar.mjs`.
 */
export function bootPath(here: string): string {
  const built = join(here, "plugin-loader", "boot.mjs");
  return existsSync(built) ? built : join(here, "loader", "boot.ts");
}

export const BOOT_PATH = bootPath(dirname(fileURLToPath(import.meta.url)));

/** The heap of one plugin process, in MiB. */
export const PLUGIN_HEAP_MB = 256;

export interface SandboxPlace {
  /** The loader file (absolute); its folder holds the loader only and is the one other folder the process reads. */
  readonly boot: string;
  /** The installed folder of one plugin version (absolute). */
  readonly dir: string;
  /** The manifest's `entry`, relative to `dir`. */
  readonly entry: string;
}

/** The entry inside the folder, or a refusal: `..`, an absolute path or another drive is outside. */
function entryPath(dir: string, entry: string): string {
  const inside = relative(dir, resolve(dir, entry));
  if (isAbsolute(entry) || inside === "" || inside.startsWith("..") || isAbsolute(inside)) {
    throw new Error("the plugin entry is outside its folder");
  }
  return join(dir, entry);
}

/** The Node arguments of a plugin process: flags, the loader, the entry. */
export function sandboxArgs(place: SandboxPlace): string[] {
  const entry = entryPath(place.dir, place.entry);
  return [
    "--permission",
    `--allow-fs-read=${dirname(place.boot)}`,
    `--allow-fs-read=${place.dir}`,
    "--disallow-code-generation-from-strings",
    `--max-old-space-size=${PLUGIN_HEAP_MB}`,
    place.boot,
    entry,
  ];
}

/** The environment of a plugin process: nothing, except what Node needs on Windows to start. */
export function sandboxEnv(
  platform: NodeJS.Platform,
  parent: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
  const root = parent.SystemRoot;
  return platform === "win32" && root !== undefined ? { SystemRoot: root } : {};
}
