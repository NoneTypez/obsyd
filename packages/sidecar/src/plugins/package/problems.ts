// What can be wrong with a plugin package (PL06, ADR 0081). `pnpm plugin:check` prints these in English; the
// install dialog of PL04 maps each code to a line of the string catalog, so both show the same result.

export type ProblemCode =
  /** `manifest.json` is missing, not JSON, or a field breaks its rule (`field` names it). */
  | "manifest"
  /** The folder or one of its files cannot be read. */
  | "unreadable"
  /** A symbolic link (it could lead out of the plugin's folder). */
  | "link"
  /** A file with another name elsewhere on the disk: a change there would change the plugin. */
  | "hardLink"
  /** A device, a socket, a pipe: not a regular file. */
  | "notFile"
  /** A part of a path outside `A-Z a-z 0-9 . _ -`. */
  | "badName"
  /** Two paths that differ only in case: one file on macOS and Windows. */
  | "caseClash"
  /** More files than the limit. */
  | "tooManyFiles"
  /** More bytes than the limit. */
  | "tooLarge"
  /** Code Node does not run: a parse error, or TypeScript it does not strip (`enum`, `namespace`). */
  | "syntax"
  /** A built-in module of Node the sandbox denies (`fs`, `net`, `child_process`, …), or a `data:` URL. */
  | "forbiddenImport"
  /** An import of a file outside the plugin's folder. */
  | "importOutside"
  /** An import of a file or a dependency the package does not have. */
  | "missingImport"
  /** A value import of the SDK, which is not there when the plugin runs: use `import type`. */
  | "sdkValue"
  /** An import whose module is computed, so nobody can check it. */
  | "dynamicImport"
  /** `process`, `require`, `fetch`, `WebSocket`, `XMLHttpRequest`, `EventSource` or `eval`. */
  | "forbiddenGlobal"
  /** The install (PL02): the code hash is not the one the person expected (compared whole). */
  | "hashMismatch";

/** A field the manifest lacks, a field it may not have, or a value that breaks the field's rule. */
export type ManifestRule = "missing" | "unknown" | "invalid";

export interface Problem {
  readonly code: ProblemCode;
  /** The file, with `/` separators, relative to the plugin's folder. */
  readonly path?: string;
  /** The line in that file, from 1. */
  readonly line?: number;
  /** The manifest field. */
  readonly field?: string;
  /** Which rule a manifest field broke (PL04): the window names it without reading `detail`. */
  readonly rule?: ManifestRule;
  /** What exactly is wrong, in English. */
  readonly detail: string;
}
