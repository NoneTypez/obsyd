import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Z04 (ADR 0112): what a release of OBSYD must hold. One version in every manifest; on macOS an ad-hoc signature
// that seals the whole bundle, with the hardened runtime and only the entitlements Node's V8 needs for its JIT.

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** Every entitlement of `Entitlements.plist`, in its order: V8 writes and runs machine code. */
export const ENTITLEMENTS = [
  "com.apple.security.cs.allow-jit",
  "com.apple.security.cs.allow-unsigned-executable-memory",
] as const;

export interface Versions {
  cargo: string;
  tauri: string;
  root: string;
  desktop: string;
}

const json = (path: string): { version?: string } => JSON.parse(readFileSync(path, "utf8"));

function cargoVersion(root: string): string {
  const text = readFileSync(join(root, "Cargo.toml"), "utf8");
  const section = text.slice(text.indexOf("[workspace.package]"));
  return /^version = "([^"]+)"/m.exec(section)?.[1] ?? "";
}

export function readVersions(root: string): Versions {
  return {
    cargo: cargoVersion(root),
    tauri: json(join(root, "apps", "desktop", "src-tauri", "tauri.conf.json")).version ?? "",
    root: json(join(root, "package.json")).version ?? "",
    desktop: json(join(root, "apps", "desktop", "package.json")).version ?? "",
  };
}

export interface Signature {
  adhoc: boolean;
  runtime: boolean;
  /** Signed by the linker only: the bundle around it is not sealed and Gatekeeper calls it damaged. */
  linkerOnly: boolean;
}

/** Reads `codesign -dv` output (it prints to stderr). */
export function signatureOf(text: string): Signature {
  const flags = /flags=0x[0-9a-f]+\(([^)]*)\)/.exec(text)?.[1]?.split(",") ?? [];
  return {
    adhoc: /^Signature=adhoc$/m.test(text),
    runtime: flags.includes("runtime"),
    linkerOnly: flags.includes("linker-signed"),
  };
}

/** The keys of an entitlements plist (or `codesign -d --entitlements - --xml`) that are set to true. */
export function entitlementKeys(plist: string): string[] {
  const keys: string[] = [];
  for (const match of plist.matchAll(/<key>([^<]+)<\/key>\s*<(true|false)\s*\/>/g)) {
    if (match[2] === "true" && match[1] !== undefined) keys.push(match[1]);
  }
  return keys;
}
