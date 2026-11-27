// The limits and lists of a plugin package (PL06; ADR 0080 p. 5, ADR 0081).

/** At most this many files are installed (hidden ones are not counted: they are not installed). */
export const MAX_FILES = 2000;

/** At most this many bytes in all files. */
export const MAX_BYTES = 20 * 1024 * 1024;

/** `manifest.json` is small; a larger one is refused before it is parsed. */
export const MAX_MANIFEST_BYTES = 64 * 1024;

/** A part of a path: the same on macOS, Windows and Linux, without Unicode normalization. */
export const NAME = /^[A-Za-z0-9._-]+$/;

/** The files Node runs: read by the code rules (outside `node_modules`). */
export const CODE_EXTENSIONS = [".ts", ".mts", ".cts", ".js", ".mjs", ".cjs"] as const;

/** TypeScript: its types are stripped by Node before it runs, and by the check before it reads. */
export const TYPESCRIPT_EXTENSIONS = [".ts", ".mts", ".cts"] as const;

/** CommonJS files are read as scripts, the rest as modules. */
export const SCRIPT_EXTENSIONS = [".cjs", ".cts"] as const;

/**
 * The built-in modules of Node a plugin may import: they compute and reach nothing outside the process.
 * Everything else built in (`fs`, `net`, `tls`, `dns`, `http`, `child_process`, `worker_threads`, `vm`,
 * `module`, `os`, `inspector`, `wasi`, …) is refused: the sandbox denies what it does anyway.
 */
export const ALLOWED_BUILTINS: ReadonlySet<string> = new Set([
  "assert",
  "assert/strict",
  "buffer",
  "crypto",
  "events",
  "path",
  "path/posix",
  "querystring",
  "string_decoder",
  "timers",
  "timers/promises",
  "url",
  "util",
  "util/types",
]);

/**
 * Globals a plugin never uses: the process (and so its environment), CommonJS loading, the network without
 * `ctx.http`, and code from strings. A local name like these is refused too: rename it.
 */
export const FORBIDDEN_GLOBALS: ReadonlySet<string> = new Set([
  "process",
  "require",
  "fetch",
  "WebSocket",
  "XMLHttpRequest",
  "EventSource",
  "eval",
]);

/** The objects a global is also reached through: `globalThis.process`. */
export const GLOBAL_OBJECTS: ReadonlySet<string> = new Set([
  "globalThis",
  "global",
  "self",
  "window",
]);

/** The SDK: types only, so no import of it may stay after the types are stripped. */
export const SDK_PACKAGE = "@obsyd/plugin-sdk";

export function hasExtension(path: string, extensions: readonly string[]): boolean {
  return extensions.some((extension) => path.endsWith(extension));
}
