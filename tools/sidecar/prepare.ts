// `pnpm sidecar:build` (ADR 0028): bundles the sidecar into packages/sidecar/dist/sidecar.mjs and copies the Node
// binary that runs this script (it must be the one of .nvmrc) to apps/desktop/src-tauri/binaries under the target
// triple. Run on the system the installer is built for.
import { execFileSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkNodeVersion, nodeBinaryPath, parseHostTriple } from "./plan.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

checkNodeVersion(process.version, readFileSync(join(root, ".nvmrc"), "utf8"));

execFileSync("pnpm", ["--filter", "@obsyd/sidecar", "build"], {
  cwd: root,
  stdio: "inherit",
  // On Windows pnpm is pnpm.cmd, which Node starts only through a shell.
  shell: process.platform === "win32",
});

const triple = parseHostTriple(execFileSync("rustc", ["-vV"], { encoding: "utf8" }));
const target = nodeBinaryPath(root, triple);
mkdirSync(dirname(target), { recursive: true });
copyFileSync(process.execPath, target);
chmodSync(target, 0o755);

const bundle = join(root, "packages", "sidecar", "dist", "sidecar.mjs");
const megabytes = (path: string) => (statSync(path).size / 1_048_576).toFixed(1);
console.log(`sidecar: Node ${process.version} ${triple} -> ${target} (${megabytes(target)} MB)`);
console.log(`sidecar: bundle ${bundle} (${megabytes(bundle)} MB)`);
// The loader of plugin processes is a file of its own beside the bundle (PL02): a missing one fails the build here.
const loader = join(root, "packages", "sidecar", "dist", "plugin-loader", "boot.mjs");
console.log(`sidecar: plugin loader ${loader} (${statSync(loader).size} bytes)`);
