import { join } from "node:path";
import type { Lang, Size } from "./args.ts";
import { DEFAULT_SIZE } from "./args.ts";
import type { StateEntry } from "./select.ts";

function sizeFolder(size: Size): string {
  const isDefault = size.width === DEFAULT_SIZE.width && size.height === DEFAULT_SIZE.height;
  return isDefault ? "" : `${size.width}x${size.height}`;
}

/** screenshots/current/<name>__<lang>.png, the same file name as the reference; other sizes get a folder. */
export function currentPath(root: string, entry: StateEntry, lang: Lang, size: Size): string {
  return join(root, "screenshots", "current", sizeFolder(size), entry.shots[lang]);
}

/** screenshots/compare/<name>__<lang>.png: the reference and the current shot side by side. */
export function comparePath(root: string, entry: StateEntry, lang: Lang, size: Size): string {
  return join(root, "screenshots", "compare", sizeFolder(size), entry.shots[lang]);
}

export function referencePath(referenceDir: string, entry: StateEntry, lang: Lang): string {
  return join(referenceDir, entry.shots[lang]);
}
