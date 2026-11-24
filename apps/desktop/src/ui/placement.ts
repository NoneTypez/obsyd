import { useCallback, useState } from "react";
import { readTokenPx } from "./tokens";

// Placement of menus, popovers and tooltips (05-Interactions): next to the anchor, inside the window.

/** The distance from the anchor (--space-1) and the margin to the window edge (2 × --space-1). */
export function useFloatingGaps() {
  const [gaps] = useState(() => {
    const gap = readTokenPx("--space-1");
    return { gap, edge: gap * 2 };
  });
  return gaps;
}

/** How far `[start, end]` must move to stay inside `[edge, size - edge]` (0 when it fits). */
export function shiftInto(start: number, end: number, size: number, edge: number): number {
  if (end > size - edge) return Math.max(edge - start, size - edge - end);
  if (start < edge) return edge - start;
  return 0;
}

const PLACED = /^translate\((-?[\d.]+)px, (-?[\d.]+)px\)$/;

/**
 * Where Radix put the wrapper: the `translate` it wrote into the style (the wrapper is fixed at the window's top
 * left) and the wrapper's size. Read from the style, not the layout: a menu open on mount could still be laid
 * out at its parked place for more than a frame and moved 334 px down (E02, Q81 п. 8).
 */
function placedBox(wrapper: HTMLElement) {
  const at = PLACED.exec(wrapper.style.transform);
  if (!at) return null;
  const left = Number(at[1]);
  const top = Number(at[2]);
  return { left, top, right: left + wrapper.offsetWidth, bottom: top + wrapper.offsetHeight };
}

/**
 * Keeps a menu inside the window like the reference does: it stays on its side and moves in by what sticks
 * out (Radix would flip it to the other side). Radix places the wrapper of the content and moves it when the
 * layout changes, so the shift is computed again from the wrapper every time its style changes (and not while
 * the wrapper is still parked).
 */
export function useKeepInWindow(edge: number) {
  return useCallback(
    (node: HTMLElement | null) => {
      const wrapper = node?.parentElement;
      if (!node || !wrapper) return;
      const fit = (again = true) => {
        // Until it has placed the content, Radix parks the wrapper above the window.
        if (wrapper.style.transform.includes("-200%")) {
          requestAnimationFrame(() => fit());
          return;
        }
        const placed = placedBox(wrapper);
        const box = placed ?? wrapper.getBoundingClientRect();
        const dx = shiftInto(box.left, box.right, window.innerWidth, edge);
        const dy = shiftInto(box.top, box.bottom, window.innerHeight, edge);
        node.style.translate = `${dx}px ${dy}px`;
        // Measured from the layout, a shift is checked once more a frame later; a real one stays the same.
        if (!placed && again && (dx !== 0 || dy !== 0)) requestAnimationFrame(() => fit(false));
      };
      const watcher = new MutationObserver(() => fit());
      watcher.observe(wrapper, { attributes: true, attributeFilter: ["style"] });
      fit();
      return () => watcher.disconnect();
    },
    [edge],
  );
}
