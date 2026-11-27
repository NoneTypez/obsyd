// A walk over the ESTree of acorn that finds what the code rules judge (PL06, ADR 0081): every module
// specifier (static or `import()`), and every reference to a forbidden global, directly or through
// `globalThis`. Names that are not references (a property after `.`, an object key, a label) are left alone.
import type { Node } from "acorn";
import { FORBIDDEN_GLOBALS, GLOBAL_OBJECTS } from "./rules.ts";

type AnyNode = Node & { readonly [field: string]: unknown };

export interface Visitor {
  /** A module specifier; `null` when it is computed. */
  specifier(node: Node, specifier: string | null): void;
  global(node: Node, name: string): void;
}

const SOURCES = new Set([
  "ImportDeclaration",
  "ExportNamedDeclaration",
  "ExportAllDeclaration",
  "ImportExpression",
]);
const KEYED = new Set(["Property", "PropertyDefinition", "MethodDefinition"]);
const NAMES_ONLY = new Set([
  "ImportSpecifier",
  "ImportDefaultSpecifier",
  "ImportNamespaceSpecifier",
  "ExportSpecifier",
  "LabeledStatement",
  "BreakStatement",
  "ContinueStatement",
  "MetaProperty",
]);

function isNode(value: unknown): value is AnyNode {
  return typeof value === "object" && value !== null && typeof (value as Node).type === "string";
}

/** The text of a string literal or of a template without expressions; otherwise `null`. */
function staticText(node: AnyNode): string | null {
  if (node.type === "Literal" && typeof node.value === "string") return node.value;
  const quasis = node.quasis as readonly { value: { cooked: string | null } }[] | undefined;
  const expressions = node.expressions as readonly unknown[] | undefined;
  if (node.type === "TemplateLiteral" && expressions?.length === 0) {
    return quasis?.[0]?.value.cooked ?? null;
  }
  return null;
}

function isReference(parent: AnyNode | null, key: string): boolean {
  if (parent === null) return true;
  if (parent.type === "MemberExpression") return key !== "property" || parent.computed === true;
  if (KEYED.has(parent.type)) return key !== "key" || parent.computed === true;
  return !NAMES_ONLY.has(parent.type);
}

/** `globalThis.process`, `globalThis["process"]`: the name of the forbidden global, or `null`. */
function throughGlobalObject(node: AnyNode): string | null {
  const object = node.object as AnyNode;
  if (object.type !== "Identifier" || !GLOBAL_OBJECTS.has(object.name as string)) return null;
  const property = node.property as AnyNode;
  const name = node.computed === true ? staticText(property) : (property.name as string);
  return name !== null && FORBIDDEN_GLOBALS.has(name) ? name : null;
}

function visit(node: AnyNode, parent: AnyNode | null, key: string, visitor: Visitor): void {
  if (SOURCES.has(node.type) && isNode(node.source)) {
    visitor.specifier(node, staticText(node.source));
  } else if (node.type === "Identifier" && isReference(parent, key)) {
    const name = node.name as string;
    if (FORBIDDEN_GLOBALS.has(name)) visitor.global(node, name);
  } else if (node.type === "MemberExpression") {
    const name = throughGlobalObject(node);
    if (name !== null) visitor.global(node, name);
  }
  for (const [field, value] of Object.entries(node)) {
    if (field === "loc") continue;
    for (const child of Array.isArray(value) ? value : [value]) {
      if (isNode(child)) visit(child, node, field, visitor);
    }
  }
}

export function walk(program: Node, visitor: Visitor): void {
  visit(program as AnyNode, null, "", visitor);
}
