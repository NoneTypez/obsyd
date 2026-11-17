import { join } from "node:path";

// Packaging of the Node sidecar (ADR 0028): the official Node binary of .nvmrc goes to the externalBin of Tauri
// under the target triple; the bundled sidecar.mjs goes to the resources. Both come in through a separate Tauri
// config that only `tauri dev` and `tauri build` read, so cargo and `pnpm check` never need the binary.

export const SIDECAR_CONFIG = join("src-tauri", "tauri.sidecar.conf.json");
const NODE_BINARY = "obsyd-node";

/** Where `externalBin: ["binaries/obsyd-node"]` expects the binary for this triple. */
export function nodeBinaryPath(root: string, triple: string): string {
  const extension = triple.includes("windows") ? ".exe" : "";
  return join(
    root,
    "apps",
    "desktop",
    "src-tauri",
    "binaries",
    `${NODE_BINARY}-${triple}${extension}`,
  );
}

/** The `host:` line of `rustc -vV`. */
export function parseHostTriple(rustcOutput: string): string {
  const line = rustcOutput.split(/\r?\n/).find((text) => text.startsWith("host: "));
  if (line === undefined) throw new Error("rustc -vV printed no host line");
  return line.slice("host: ".length).trim();
}

/** The packed Node must be the one of .nvmrc. */
export function checkNodeVersion(running: string, nvmrc: string): void {
  const wanted = nvmrc.trim();
  if (running !== `v${wanted}`) {
    throw new Error(`the sidecar must be packed with Node ${wanted} (.nvmrc), this is ${running}`);
  }
}

/** `tauri dev` and `tauri build` get the sidecar config; other commands pass through unchanged. */
export function tauriArgs(argv: readonly string[]): string[] {
  const [command, ...rest] = argv;
  if (command === "dev" || command === "build")
    return [command, "--config", SIDECAR_CONFIG, ...rest];
  return [...argv];
}
