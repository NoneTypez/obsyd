import type { LayoutItem } from "./layout-engine";
import data from "./widgets.json";

// The widgets of the dashboard (prototype `screens/dashboard.js` `SPEC`): the size presets of the size menu,
// the size a widget is added with, and the bounds a drag-resize snaps inside. The core reads the same file
// (`commands/dashboard`), so the window and the core judge a layout by one list.

export interface WidgetSize {
  /** `dash.size.<name>` */
  name: string;
  w: number;
  h: number;
}

export interface WidgetSpec {
  id: string;
  sizes: readonly WidgetSize[];
  def: { w: number; h: number };
  min: { w: number; h: number };
  max: { w: number; h: number };
  /** Shown only while there is data for it (futures positions). */
  onlyWithData: boolean;
}

export const MIN_ROWS = data.minRows;
export const MAX_ROWS = data.maxRows;

function specOfData(raw: (typeof data.widgets)[number]): WidgetSpec {
  const sizes = raw.sizes.map(([name, w, h]) => ({
    name: String(name),
    w: Number(w),
    h: Number(h),
  }));
  const ws = sizes.map((s) => s.w);
  const hs = sizes.map((s) => s.h);
  return {
    id: raw.id,
    sizes,
    def: { w: raw.def[0] as number, h: raw.def[1] as number },
    min: { w: Math.min(...ws), h: Math.min(...hs) },
    max: { w: Math.max(...ws), h: Math.max(...hs) },
    onlyWithData: "onlyWithData" in raw && raw.onlyWithData === true,
  };
}

const SPECS = new Map(data.widgets.map((raw) => [raw.id, specOfData(raw)]));

/** Every widget id, in the order of the prototype (the gallery offers them in this order). */
export const WIDGET_IDS: readonly string[] = data.widgets.map((w) => w.id);

export function isWidgetId(id: string): boolean {
  return SPECS.has(id);
}

export function specOf(id: string): WidgetSpec {
  const spec = SPECS.get(id);
  if (!spec) throw new Error(`unknown widget ${id}`);
  return spec;
}

/** The layout of a dashboard nobody arranged: with the futures widget when there are open positions. */
export function defaultLayout(futures: boolean): LayoutItem[] {
  return (futures ? data.defaults.futures : data.defaults.plain).map((item) => ({ ...item }));
}
