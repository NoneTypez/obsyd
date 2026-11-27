// The plugin SDK is types only (PL01, ADR 0080): a plugin imports it with `import type`, which Node erases,
// so no SDK code exists at run time and none can reach the network or the disk by itself.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type ModuleItem, parseSync } from "@swc/core";
import { describe, expect, it } from "vitest";

const SDK = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "packages",
  "plugin-sdk",
  "src",
);

/** Why a top-level statement is not a type, or null when it is one. */
function nonType(item: ModuleItem): string | null {
  switch (item.type) {
    case "TsInterfaceDeclaration":
    case "TsTypeAliasDeclaration":
      return null;
    case "ImportDeclaration":
      return item.typeOnly ? null : "a value import";
    case "ExportNamedDeclaration":
      return item.typeOnly ? null : "a value export";
    case "ExportAllDeclaration":
      return "export * (may re-export values)";
    case "ExportDeclaration": {
      const kind = item.declaration.type;
      return kind === "TsInterfaceDeclaration" || kind === "TsTypeAliasDeclaration" ? null : kind;
    }
    default:
      return item.type;
  }
}

/** The values in a TypeScript source, as `line: reason`. */
function valuesIn(source: string): string[] {
  const module = parseSync(source, { syntax: "typescript" });
  const start = module.span.start;
  return module.body.flatMap((item) => {
    const reason = nonType(item);
    if (reason === null) return [];
    const line = source.slice(0, item.span.start - start).split("\n").length;
    return [`${line}: ${reason}`];
  });
}

describe("valuesIn", () => {
  it("accepts interfaces, type aliases and type-only imports and exports", () => {
    const source = [
      'import type { A } from "./a.ts";',
      "export interface B { readonly a: A }",
      "export type C = B | null;",
      'export type { D } from "./d.ts";',
    ].join("\n");
    expect(valuesIn(source)).toEqual([]);
  });

  it.each([
    ["export const x = 1;", "a constant"],
    ["export function f() {}", "a function"],
    ["export enum E { A }", "an enum"],
    ["export class K {}", "a class"],
    ['import { a } from "./a.ts";', "a value import"],
    ['export { a } from "./a.ts";', "a value re-export"],
    ['export * from "./a.ts";', "export *"],
    ['fetch("https://example.org");', "a statement"],
  ])("finds a value: %s (%s)", (source) => {
    expect(valuesIn(source)).toHaveLength(1);
  });
});

describe("the plugin SDK", () => {
  const files = readdirSync(SDK).filter((name) => name.endsWith(".ts"));

  it("has its files", () => {
    expect(files).toEqual(expect.arrayContaining(["index.ts", "manifest.ts", "context.ts"]));
  });

  it.each(files)("%s declares only types", (name) => {
    expect(valuesIn(readFileSync(join(SDK, name), "utf8"))).toEqual([]);
  });
});
