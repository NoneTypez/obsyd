// The loader of a plugin process (PL01, ADR 0080). The permission model of Node leaves a few process
// functions open (`process.kill` reaches any process of the user); they go before any plugin code runs.
// The loader is a convenience, not the boundary: the process and the host's checks are.
import { pathToFileURL } from "node:url";

/** Process functions a plugin never needs: signals, native bindings and addons, the working folder, ids. */
export const HIDDEN = [
  "kill",
  "_kill",
  "binding",
  "_linkedBinding",
  "dlopen",
  "chdir",
  "abort",
  "setuid",
  "setgid",
  "seteuid",
  "setegid",
  "setgroups",
  "initgroups",
] as const;

function hide(): void {
  for (const name of HIDDEN) {
    Object.defineProperty(process, name, {
      value: undefined,
      writable: false,
      configurable: false,
    });
  }
}

async function load(entry: string): Promise<void> {
  const plugin = (await import(pathToFileURL(entry).href)) as { default?: unknown };
  if (typeof plugin.default !== "function") {
    process.stderr.write("the plugin entry has no default function\n");
    process.exitCode = 3;
  }
}

const entry = process.argv[2];
if (entry === undefined) {
  process.stderr.write("the loader needs the plugin entry\n");
  process.exitCode = 2;
} else {
  hide();
  await load(entry);
}
