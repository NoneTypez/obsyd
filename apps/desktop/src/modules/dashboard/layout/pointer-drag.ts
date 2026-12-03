import { type GridBox, type GridMetrics, gridMetrics, moveCell, resizeCell } from "./drag-math";
import { type LayoutItem, place } from "./layout-engine";
import { specOf } from "./widget-specs";

// One drag of a widget by its handle (prototype `layout.js` `pointerdown`/`pointermove`): a move carries the
// widget with the pointer (`transform`) while the layout under it is placed again cell by cell; a resize changes
// the widget's own size. The layout is placed again only when the target cell changes.

export type DragMode = "move" | "resize";

export interface DragSession {
  mode: DragMode;
  id: string;
  tile: HTMLElement;
  sx: number;
  sy: number;
  m: GridMetrics;
  it: LayoutItem;
  start: LayoutItem[];
  last: string | null;
  next: LayoutItem[] | null;
}

export function gridBox(grid: HTMLElement): GridBox {
  const r = grid.getBoundingClientRect();
  return {
    left: r.left,
    top: r.top,
    width: grid.clientWidth,
    gap: Number.parseFloat(getComputedStyle(grid).columnGap) || 0,
    scrollLeft: grid.scrollLeft,
    scrollTop: grid.scrollTop,
  };
}

export function startDrag(
  mode: DragMode,
  grid: HTMLElement,
  tile: HTMLElement,
  items: LayoutItem[],
  at: { id: string; x: number; y: number },
): DragSession | null {
  const it = items.find((i) => i.id === at.id);
  if (!it) return null;
  const m = gridMetrics(gridBox(grid), tile.getBoundingClientRect(), it.h);
  return {
    mode,
    id: at.id,
    tile,
    sx: at.x,
    sy: at.y,
    m,
    it: { ...it },
    start: items,
    last: null,
    next: null,
  };
}

/** The layout for the pointer at `x`, `y`; `null` while the target cell is the one already placed. */
export function dragStep(d: DragSession, x: number, y: number): LayoutItem[] | null {
  const dx = x - d.sx;
  const dy = y - d.sy;
  let { x: cx, y: cy, w, h } = d.it;
  if (d.mode === "move") {
    d.tile.style.transform = `translate(${dx}px,${dy}px)`;
    ({ x: cx, y: cy } = moveCell(d.m, d.it, dx, dy));
  } else {
    ({ w, h } = resizeCell(d.m, d.it, specOf(d.id), dx, dy));
  }
  const key = `${cx},${cy},${w},${h}`;
  if (key === d.last) return null;
  d.last = key;
  d.next = place(d.start, d.id, cx, cy, w, h);
  return d.next;
}

/** What the grid draws during a drag: a moved widget keeps its cell (it follows the pointer instead). */
export function shownDuringDrag(items: LayoutItem[], d: DragSession | null): LayoutItem[] {
  if (d?.mode !== "move") return items;
  return items.map((i) => (i.id === d.id ? { ...d.it } : i));
}
