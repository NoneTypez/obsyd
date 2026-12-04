import { execFileSync } from "node:child_process";

/**
 * What the Rust part of `pnpm check:merge` depends on: a change to any of these runs clippy and `cargo test`.
 * A path ending in `/` is a folder, one ending in `*` a prefix, any other an exact file.
 * `merge-scope.test.ts` checks that every `include_str!`/`include_bytes!` of the core is covered.
 */
export const RUST_TRIGGERS: readonly string[] = [
  "apps/desktop/src-tauri/",
  "Cargo.toml",
  "Cargo.lock",
  "rust-toolchain*",
  // The Rust tests run the real sidecar (and its dependencies) with the Node of `.nvmrc`.
  "packages/sidecar/",
  "packages/plugin-sdk/",
  "pnpm-lock.yaml",
  ".nvmrc",
  // `tests/common/plugin.rs` installs the plugin template.
  "templates/plugin/",
  // `tests/bindings.rs` compares the committed bindings with the generated ones.
  "apps/desktop/src/core/bindings.ts",
  // Compiled into the core with `include_str!(concat!(env!("CARGO_MANIFEST_DIR"), …))`.
  "apps/desktop/src/core/i18n/strings.json",
  "apps/desktop/src/modules/dashboard/layout/widgets.json",
];

function covers(trigger: string, path: string): boolean {
  if (trigger.endsWith("/")) return path.startsWith(trigger);
  if (trigger.endsWith("*")) return path.startsWith(trigger.slice(0, -1));
  return path === trigger;
}

/** Whether any of the changed paths (relative to the repository, `/`-separated) matters to the Rust part. */
export function touchesRust(paths: readonly string[]): boolean {
  return paths.some((path) => RUST_TRIGGERS.some((trigger) => covers(trigger, path)));
}

export interface IncludedPath {
  path: string;
  /** `concat!(env!("CARGO_MANIFEST_DIR"), "/…")`: relative to the crate, not to the file. */
  fromManifest: boolean;
}

const INCLUDE =
  /include_(?:str|bytes)!\s*\(\s*(concat!\s*\(\s*env!\s*\(\s*"CARGO_MANIFEST_DIR"\s*\)\s*,\s*)?"([^"]+)"/g;

/** The files a Rust source includes at compile time, in the order they appear. */
export function includedPaths(source: string): IncludedPath[] {
  return [...source.matchAll(INCLUDE)].map((match) => {
    const fromManifest = match[1] !== undefined;
    const path = match[2] ?? "";
    return { path: fromManifest ? path.replace(/^\//, "") : path, fromManifest };
  });
}

function git(root: string, args: string[]): string[] {
  const out = execFileSync("git", args, {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  return out.split("\n").filter((line) => line.length > 0);
}

/**
 * The files the branch changes against `main` (since their merge base), with the working tree and untracked
 * files; `null` when git cannot tell (then the Rust part runs).
 */
export function changedFiles(root: string, base = "main"): string[] | null {
  try {
    const [mergeBase] = git(root, ["merge-base", "HEAD", base]);
    if (mergeBase === undefined) return null;
    const changed = git(root, ["diff", "--name-only", mergeBase]);
    const untracked = git(root, ["ls-files", "--others", "--exclude-standard"]);
    return [...new Set([...changed, ...untracked])];
  } catch {
    return null;
  }
}
