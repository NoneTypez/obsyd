// The `tauri` script of apps/desktop (ADR 0028): `tauri dev` and `tauri build` first prepare the sidecar (Node and
// sidecar.mjs) and then read the sidecar config on top of tauri.conf.json; every other command passes through.
import { execFileSync, spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { tauriArgs } from "./plan.ts";

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const args = tauriArgs(argv);
const windows = process.platform === "win32";

if (args.length !== argv.length) {
  execFileSync(process.execPath, [join(here, "prepare.ts")], { stdio: "inherit" });
}

// The tauri CLI of apps/desktop is tauri.cmd on Windows, which Node starts only through a shell.
const result = spawnSync("tauri", args, { stdio: "inherit", shell: windows });
process.exit(result.status ?? 1);
