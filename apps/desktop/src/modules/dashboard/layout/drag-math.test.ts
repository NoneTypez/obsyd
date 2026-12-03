import { describe, expect, it } from "vitest";
import { type GridMetrics, gridMetrics, moveCell, resizeCell, tileRect } from "./drag-math";
import { type LayoutItem, noOverlap, place } from "./layout-engine";
import { defaultLayout, specOf } from "./widget-specs";

// A grid of 1176 px with gaps of 16 px: columns of 83.33 px, rows of 80 px (the shape of the reference at 1440×900).
const grid = { left: 100, top: 50, width: 1176, gap: 16, scrollLeft: 0, scrollTop: 0 };
const get = (items: readonly LayoutItem[], id: string) =>
  items.find((i) => i.id === id) as LayoutItem;

function metricsOf(it: LayoutItem): GridMetrics {
  const m = gridMetrics(
    grid,
    { left: 0, top: 0, width: 0, height: it.h * 80 + (it.h - 1) * 16 },
    it.h,
  );
  return { ...m, rect: tileRect(m, it) };
}

describe("drag math", () => {
  it("measures the columns and rows from the grid and the widget, as the prototype does", () => {
    const m = gridMetrics(grid, { left: 0, top: 0, width: 0, height: 272 }, 3);
    expect(m.colW).toBeCloseTo(83.333, 3);
    expect(m.rowH).toBe(80);
  });

  it("1. drags top towards the top left: it moves up and nothing overlaps (interact.mjs)", () => {
    const start = defaultLayout(false);
    const top = get(start, "top");
    const m = metricsOf(top);
    const grip = { x: m.rect.left + 24, y: m.rect.top + 20 };
    const balance = tileRect(m, get(start, "balance"));
    const target = {
      x: balance.left + balance.width / 2 - 200,
      y: balance.top + balance.height / 2 - 100,
    };
    const cell = moveCell(m, top, target.x - grip.x, target.y - grip.y);
    const next = place(start, "top", cell.x, cell.y);
    const after = get(next, "top");
    expect(after.y < top.y || after.x !== top.x).toBe(true);
    expect(noOverlap(next)).toBe(true);
  });

  it("2. resizes quotes from its corner within its bounds (interact.mjs)", () => {
    const start = defaultLayout(false);
    const quotes = get(start, "quotes");
    const size = resizeCell(metricsOf(quotes), quotes, specOf("quotes"), -120, 120);
    const next = place(start, "quotes", undefined, undefined, size.w, size.h);
    const q1 = get(next, "quotes");
    expect(q1.w !== quotes.w || q1.h !== quotes.h).toBe(true);
    expect(q1.w >= 3 && q1.w <= 4 && q1.h >= 3).toBe(true);
    expect(noOverlap(next)).toBe(true);
  });

  it("keeps a moved widget inside the columns and below row 0", () => {
    const top = get(defaultLayout(false), "top");
    expect(moveCell(metricsOf(top), top, 5000, -5000)).toEqual({ x: 9, y: 0 });
  });

  it("keeps a resized widget inside its bounds and the columns left of it", () => {
    const stats = get(defaultLayout(false), "stats");
    expect(resizeCell(metricsOf(stats), stats, specOf("stats"), 5000, 5000)).toEqual({
      w: 3,
      h: 3,
    });
    expect(resizeCell(metricsOf(stats), stats, specOf("stats"), -5000, -5000)).toEqual({
      w: 3,
      h: 2,
    });
  });
});
