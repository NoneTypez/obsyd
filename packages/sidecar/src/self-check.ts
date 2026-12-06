// `self.check` (Z04, ADR 0112): the self-test of an installed application (`OBSYD --sidecar-self-test <log>`) asks
// whether the parts the sidecar loads from its resources are there: playwright-core (the plugin browser, PL03,
// an external import beside sidecar.mjs) and the plugin loader (PL02). Names a version and a yes/no, no path.
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { BOOT_PATH } from "./plugins/sandbox.ts";

export interface SelfCheck {
  playwright: string | null;
  loader: boolean;
}

interface Places {
  boot: string;
  /** Imports playwright-core and gives its version. */
  load: () => Promise<string>;
}

async function playwrightVersion(): Promise<string> {
  await import("playwright-core");
  const require = createRequire(import.meta.url);
  const manifest = require("playwright-core/package.json") as { version: string };
  return manifest.version;
}

export async function selfCheck(
  places: Places = { boot: BOOT_PATH, load: playwrightVersion },
): Promise<SelfCheck> {
  const playwright = await places.load().catch(() => null);
  return { playwright, loader: existsSync(places.boot) };
}

export function selfCheckHandlers() {
  return { "self.check": async () => selfCheck() };
}
