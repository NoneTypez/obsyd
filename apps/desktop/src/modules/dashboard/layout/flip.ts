// FLIP of the widgets after a layout change (prototype `layout.js` `applyLayout`): each widget is put back where
// it stood with a `transform` and no transition, then the transform is dropped, so the widget's own CSS
// transition carries it to its new cell. Only `transform` moves; nothing moves for reduced motion or a snapshot.

export type Positions = Map<string, { left: number; top: number }>;

const widgetsOf = (grid: HTMLElement) => [...grid.querySelectorAll<HTMLElement>("[data-widget]")];

export function reducedMotion(): boolean {
  if (document.documentElement.hasAttribute("data-freeze")) return true;
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** Where each widget of the grid stands now. */
export function measure(grid: HTMLElement): Positions {
  const positions: Positions = new Map();
  for (const el of widgetsOf(grid)) {
    const r = el.getBoundingClientRect();
    positions.set(el.dataset.widget ?? "", { left: r.left, top: r.top });
  }
  return positions;
}

/** Plays the move of every widget (but `skip`) from `before` to where it stands now. */
export function play(grid: HTMLElement, before: Positions, skip: string | null): void {
  if (reducedMotion()) return;
  for (const el of widgetsOf(grid)) {
    const id = el.dataset.widget ?? "";
    const first = before.get(id);
    if (!first || id === skip) continue;
    const last = el.getBoundingClientRect();
    const dx = first.left - last.left;
    const dy = first.top - last.top;
    if (!dx && !dy) continue;
    el.style.transition = "none";
    el.style.transform = `translate(${dx}px,${dy}px)`;
    void el.offsetWidth;
    el.style.transition = "";
    el.style.transform = "";
  }
}
