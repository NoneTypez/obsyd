import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runPrototype } from "../../../ui/prototype.testing";
import type { LayoutItem } from "./layout-engine";

/** The prototype's own `O.layout` (prototype/layout.js), run as is: our port is compared with it, never copied. */
export interface PrototypeLayout {
  COLS: number;
  place: (
    items: LayoutItem[],
    id: string,
    x?: number,
    y?: number,
    w?: number,
    h?: number,
  ) => LayoutItem[];
  compact: (items: LayoutItem[]) => LayoutItem[];
  rows: (items: LayoutItem[]) => number;
  firstFree: (items: LayoutItem[], w: number, h: number) => { x: number; y: number };
  sizeClass: (w: number) => string;
}

interface Spec {
  sizes: [string, number, number][];
  def: [number, number];
  min: [number, number];
  max: [number, number];
  onlyWithData?: boolean;
}

interface Globals {
  window: { OBSYD?: { layout: PrototypeLayout; dash: { spec: (id: string) => Spec } } };
  document: { addEventListener: () => void };
}

function load(): Globals {
  const globals: Globals = { window: {}, document: { addEventListener: () => undefined } };
  runPrototype("layout.js", globals);
  const obsyd = globals.window.OBSYD as unknown as Record<string, unknown>;
  Object.assign(obsyd, { ui: { esc: (s: string) => s }, data: {}, format: {} });
  runPrototype("screens/dashboard.js", globals);
  return globals;
}

const loaded = load();

export const prototypeLayout = (loaded.window.OBSYD as { layout: PrototypeLayout }).layout;
export const prototypeSpec = (id: string): Spec =>
  (loaded.window.OBSYD as { dash: { spec: (id: string) => Spec } }).dash.spec(id);

const SOURCE = readFileSync(
  join(
    import.meta.dirname,
    "..",
    "..",
    "..",
    "..",
    "..",
    "..",
    "prototype",
    "screens",
    "dashboard.js",
  ),
  "utf8",
);

/** `DEFAULT` / `DEFAULT_FUTURES` of the prototype, read from its source (they are private to its module). */
export function prototypeDefault(name: "DEFAULT" | "DEFAULT_FUTURES"): LayoutItem[] {
  const found = new RegExp(`var ${name} = (\\[[\\s\\S]*?\\]);`).exec(SOURCE);
  if (!found?.[1]) throw new Error(`${name} not found`);
  return JSON.parse(found[1].replace(/(\w+):/g, '"$1":')) as LayoutItem[];
}

/** Keys of the prototype's `SPEC` in order (the gallery offers widgets in this order). */
export function prototypeWidgetIds(): string[] {
  const block = /var SPEC = \{([\s\S]*?)\n {2}\};/.exec(SOURCE)?.[1] ?? "";
  return [...block.matchAll(/^\s{4}(\w+):/gm)].map((m) => m[1] as string);
}
