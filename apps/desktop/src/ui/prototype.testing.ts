import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";

// Tests compare our marks and icons with the prototype's own builders (prototype/ in the repository is a byte
// copy of the design folder): one source of geometry, read here, never copied by hand.
const PROTOTYPE = join(import.meta.dirname, "..", "..", "..", "..", "prototype");

/** Runs a prototype script in a fresh context with `globals` and returns that context. */
export function runPrototype<T extends object>(file: string, globals: T): T {
  runInNewContext(readFileSync(join(PROTOTYPE, file), "utf8"), globals);
  return globals;
}

/** An SVG element reduced to what draws it: tag, attributes (style declarations included) and children. */
export type Shape = { tag: string; attrs: Record<string, string>; children: Shape[] };

const NOT_DRAWING = new Set(["id", "class", "xmlns", "role", "aria-label", "aria-hidden", "style"]);

/** `url(#<any prefix>a)` → `url(#a)`: ids differ between builders, the letter that ends them does not. */
const ref = (value: string) => value.replace(/url\(#[^)]*?(\w)\)/, "url(#$1)");

export function shape(el: Element): Shape {
  const attrs: Record<string, string> = {};
  for (const a of el.attributes) if (!NOT_DRAWING.has(a.name)) attrs[a.name] = ref(a.value);
  for (const decl of (el.getAttribute("style") ?? "").split(";")) {
    const [name, value] = decl.split(":");
    if (name?.trim() && value) attrs[name.trim()] = value.trim();
  }
  const children = [...el.children].filter((c) => c.tagName.toLowerCase() !== "title");
  return { tag: el.tagName.toLowerCase(), attrs, children: children.map(shape) };
}

/** Parses markup and returns the shapes of its top-level SVGs (one for a mark, two for a lockup). */
export function svgShapes(markup: string): Shape[] {
  const host = document.createElement("div");
  host.innerHTML = markup;
  return [...host.querySelectorAll("svg")].map(shape);
}
