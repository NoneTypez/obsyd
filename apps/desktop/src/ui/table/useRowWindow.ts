import { useVirtualizer } from "@tanstack/react-virtual";
import { type RefObject, useMemo } from "react";
import { readTokenPx } from "../tokens";

// Rows are drawn a little beyond the window so a fast scroll never shows an empty strip.
const OVERSCAN = 8;

// A table that has no size yet (a hidden tab, a test without layout) draws its first rows instead of none.
const UNMEASURED_ROWS = 40;

/**
 * Which rows of a long list are drawn. The rest are two spacer rows (above and below) of the height they
 * would take, so the scrollbar and the sticky header behave as with all rows (Q09).
 */
export function useRowWindow(
  count: number,
  scroll: RefObject<HTMLElement | null>,
  keyOf: (index: number) => string,
) {
  // A row is `--row-height` plus its top border; rows that are taller (a box in a cell) are measured.
  const estimate = useMemo(() => readTokenPx("--row-height") + readTokenPx("--border-width"), []);
  const virtual = useVirtualizer({
    count,
    getScrollElement: () => scroll.current,
    estimateSize: () => estimate,
    getItemKey: keyOf,
    overscan: OVERSCAN,
  });
  const items = virtual.getVirtualItems();
  const first = items[0];
  const last = items[items.length - 1];
  if (!first || !last) {
    const shown = Math.min(count, UNMEASURED_ROWS);
    return {
      indexes: Array.from({ length: shown }, (_, index) => index),
      before: 0,
      after: (count - shown) * estimate,
      measure: virtual.measureElement,
    };
  }
  return {
    indexes: items.map((item) => item.index),
    before: first.start,
    after: virtual.getTotalSize() - last.end,
    measure: virtual.measureElement,
  };
}
