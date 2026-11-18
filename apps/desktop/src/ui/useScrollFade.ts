import { useCallback, useEffect, useRef } from "react";

/**
 * Marks a scroll block with `data-more` while there is more to scroll below, so its last rows fade
 * (prototype `fadeScroller`). Put `ref` on the block and `check` on its `onScroll`; pass what changes the
 * content (rows, an order) as `watch` so the mark is set again when the block grows or shrinks.
 */
export function useScrollFade<T extends HTMLElement = HTMLDivElement>(watch?: unknown) {
  const ref = useRef<T>(null);
  const check = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const more =
      el.scrollHeight > el.clientHeight + 1 && el.scrollTop + el.clientHeight < el.scrollHeight - 1;
    el.toggleAttribute("data-more", more);
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `watch` only asks for a new check
  useEffect(check, [check, watch]);
  useEffect(() => {
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, [check]);
  return { ref, check };
}
