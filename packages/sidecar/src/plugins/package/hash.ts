// The code hash of a plugin package (ADR 0080 p. 6). One line per file, `<sha256 hex>  <path>\n` as
// `shasum -a 256` prints it, lines in byte order of the paths, then the SHA-256 of that text:
// `cd <folder> && find . -type f ! -path '*/.*' | sed 's|^\./||' | LC_ALL=C sort | xargs shasum -a 256 | shasum -a 256`.
import { createHash } from "node:crypto";

export interface PackageFile {
  /** Relative to the plugin's folder, with `/` separators. */
  readonly path: string;
  /** The bytes read once: the check, the hash and the install (PL02) use these. */
  readonly bytes: Uint8Array;
}

function sha256(bytes: Uint8Array | string): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Byte order of UTF-8 paths, which is `LC_ALL=C sort` (paths are ASCII by the name rule anyway). */
export function byPathBytes(a: { readonly path: string }, b: { readonly path: string }): number {
  return Buffer.compare(Buffer.from(a.path), Buffer.from(b.path));
}

export function packageHash(files: readonly PackageFile[]): string {
  const lines = [...files].sort(byPathBytes).map((file) => `${sha256(file.bytes)}  ${file.path}\n`);
  return sha256(lines.join(""));
}
