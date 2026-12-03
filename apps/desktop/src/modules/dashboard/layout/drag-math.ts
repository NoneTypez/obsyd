import { COLS, type LayoutItem } from "./layout-engine";
import type { WidgetSpec } from "./widget-specs";

// Pointer movement to grid cells (prototype `layout.js` `metrics` and `pointermove`): the widget snaps to the
// nearest cell; a move stays inside the columns, a resize inside the widget's bounds and the columns right of it.

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The grid's box: page position, inner width, the gap between cells, and how far it is scrolled. */
export interface GridBox {
  left: number;
  top: number;
  width: number;
  gap: number;
  scrollLeft: number;
  scrollTop: number;
}

export interface GridMetrics {
  left: number;
  top: number;
  gap: number;
  colW: number;
  rowH: number;
  scrollLeft: number;
  scrollTop: number;
  /** The widget's box when the drag started. */
  rect: Rect;
}

/** Columns from the grid's width; the row height from the widget's own height, as the prototype measures. */
export function gridMetrics(grid: GridBox, rect: Rect, h: number): GridMetrics {
  return {
    left: grid.left,
    top: grid.top,
    gap: grid.gap,
    colW: (grid.width - grid.gap * (COLS - 1)) / COLS,
    rowH: (rect.height - (h - 1) * grid.gap) / h,
    scrollLeft: grid.scrollLeft,
    scrollTop: grid.scrollTop,
    rect,
  };
}

/** Where a widget stands on the page for these metrics. */
export function tileRect(m: GridMetrics, it: LayoutItem): Rect {
  return {
    left: m.left - m.scrollLeft + it.x * (m.colW + m.gap),
    top: m.top - m.scrollTop + it.y * (m.rowH + m.gap),
    width: it.w * m.colW + (it.w - 1) * m.gap,
    height: it.h * m.rowH + (it.h - 1) * m.gap,
  };
}

/** The cell a widget dragged by `dx`, `dy` from its start lands on. */
export function moveCell(
  m: GridMetrics,
  it: LayoutItem,
  dx: number,
  dy: number,
): { x: number; y: number } {
  const x = Math.round((m.rect.left + dx - m.left + m.scrollLeft) / (m.colW + m.gap));
  const y = Math.round((m.rect.top + dy - m.top + m.scrollTop) / (m.rowH + m.gap));
  return { x: Math.max(0, Math.min(COLS - it.w, x)), y: Math.max(0, y) };
}

/** The size a widget resized by `dx`, `dy` from its corner snaps to. */
export function resizeCell(
  m: GridMetrics,
  it: LayoutItem,
  spec: WidgetSpec,
  dx: number,
  dy: number,
): { w: number; h: number } {
  const w = Math.round((m.rect.width + dx + m.gap) / (m.colW + m.gap));
  const h = Math.round((m.rect.height + dy + m.gap) / (m.rowH + m.gap));
  return {
    w: Math.max(spec.min.w, Math.min(Math.min(spec.max.w, COLS - it.x), w)),
    h: Math.max(spec.min.h, Math.min(spec.max.h, h)),
  };
}
