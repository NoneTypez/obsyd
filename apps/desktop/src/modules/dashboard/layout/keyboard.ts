import { type LayoutItem, place, rows } from "./layout-engine";
import { isWidgetId, specOf } from "./widget-specs";

// The keyboard on a widget's handle (prototype `layout.js` `keydown`): an arrow moves the widget one cell,
// Shift with an arrow makes it one cell wider, narrower, taller or shorter inside its bounds. One change from the
// prototype (ADR 0104): one row down alone is always pulled back up by the compaction, so ArrowDown moves the
// widget to the first row where it really ends lower, past the widgets under it.

const STEPS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

function moveDown(items: readonly LayoutItem[], it: LayoutItem): LayoutItem[] {
  for (let y = it.y + 1; y <= rows(items); y++) {
    const next = place(items, it.id, it.x, y);
    if ((next.find((i) => i.id === it.id) as LayoutItem).y > it.y) return next;
  }
  return place(items, it.id);
}

/** The layout after a key on `id`'s handle; `null` when the key is not an arrow or the widget is not there. */
export function keyStep(
  items: readonly LayoutItem[],
  id: string,
  key: { key: string; shiftKey: boolean },
): LayoutItem[] | null {
  const step = STEPS[key.key];
  const it = items.find((i) => i.id === id);
  if (!step || !it || !isWidgetId(id)) return null;
  const [dx, dy] = step;
  if (!key.shiftKey) return dy > 0 ? moveDown(items, it) : place(items, id, it.x + dx, it.y + dy);
  const { min, max } = specOf(id);
  const w = Math.max(min.w, Math.min(max.w, it.w + dx));
  const h = Math.max(min.h, Math.min(max.h, it.h + dy));
  return place(items, id, it.x, it.y, w, h);
}

/** What the live region says after a step: the widget and its cell (from 1), or its size after a resize. */
export function announceStep(
  t: (key: string, vars?: Record<string, string | number>) => string,
  it: LayoutItem,
  resized: boolean,
): string {
  const widget = t(`dash.w.${it.id}`);
  return resized
    ? t("dash.edit.resized", { widget, w: it.w, h: it.h })
    : t("dash.edit.moved", { widget, x: it.x + 1, y: it.y + 1 });
}
