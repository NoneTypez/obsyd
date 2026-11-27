// What a plugin may import (PL06, ADR 0081): its own files by a relative path with the extension, the harmless
// built-in modules of `ALLOWED_BUILTINS`, and dependencies that lie in its own `node_modules`. The SDK is types
// only, so an import of it that is left after the types are stripped would fail when the plugin runs.
import { isBuiltin } from "node:module";
import { posix } from "node:path";
import type { ProblemCode } from "./problems.ts";
import { ALLOWED_BUILTINS, SDK_PACKAGE } from "./rules.ts";

export interface SpecifierProblem {
  readonly code: ProblemCode;
  readonly detail: string;
}

const URL_SCHEME = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

function relativeImport(from: string, specifier: string, files: ReadonlySet<string>) {
  const target = posix.normalize(posix.join(posix.dirname(from), specifier));
  if (target === ".." || target.startsWith("../")) {
    return {
      code: "importOutside",
      detail: `${specifier} is outside the plugin's folder`,
    } as const;
  }
  return files.has(target)
    ? null
    : ({
        code: "missingImport",
        detail: `${specifier}: no such file (name its extension)`,
      } as const);
}

function packageName(specifier: string): string {
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : (parts[0] ?? specifier);
}

function packageImport(specifier: string, files: ReadonlySet<string>): SpecifierProblem | null {
  const name = packageName(specifier);
  if (name === SDK_PACKAGE) {
    return { code: "sdkValue", detail: `import ${SDK_PACKAGE} with import type: it has no code` };
  }
  const folder = `node_modules/${name}/`;
  for (const file of files) if (file.startsWith(folder)) return null;
  return { code: "missingImport", detail: `${name} is not in the package's node_modules` };
}

function builtinImport(specifier: string): SpecifierProblem | null {
  const name = specifier.startsWith("node:") ? specifier.slice("node:".length) : specifier;
  return ALLOWED_BUILTINS.has(name)
    ? null
    : { code: "forbiddenImport", detail: `${specifier}: the sandbox denies it, use ctx` };
}

/** The problem of one module specifier of `from`, or `null`; a `null` specifier was computed. */
export function checkSpecifier(
  from: string,
  specifier: string | null,
  files: ReadonlySet<string>,
): SpecifierProblem | null {
  if (specifier === null) {
    return { code: "dynamicImport", detail: "the module of import() must be a fixed text" };
  }
  if (specifier.startsWith("./") || specifier.startsWith("../")) {
    return relativeImport(from, specifier, files);
  }
  if (
    specifier.startsWith("/") ||
    specifier.startsWith("\\") ||
    /^[a-zA-Z]:[\\/]/.test(specifier)
  ) {
    return { code: "importOutside", detail: `${specifier} is an absolute path` };
  }
  if (specifier.startsWith("node:") || isBuiltin(specifier)) return builtinImport(specifier);
  if (URL_SCHEME.test(specifier)) {
    return { code: "forbiddenImport", detail: `${specifier.split(":")[0]}: code from a URL` };
  }
  return packageImport(specifier, files);
}
