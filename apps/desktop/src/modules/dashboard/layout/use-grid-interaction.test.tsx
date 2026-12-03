import { fireEvent, render, screen } from "@testing-library/react";
import { useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CATALOGS } from "../../../core/i18n/catalog";
import { createTranslator } from "../../../core/i18n/translator";
import { type LayoutItem, noOverlap } from "./layout-engine";
import { useGridInteraction } from "./use-grid-interaction";
import { defaultLayout } from "./widget-specs";

// The grid of the reference at 1440×900: 1176 px wide, gaps of 16 px, columns of 83.33 px, rows of 80 px.
const COL = (1176 - 16 * 11) / 12;
const ROW = 80;
const GAP = 16;
const t = createTranslator("en", CATALOGS).t;
let kept: LayoutItem[] = [];

function rectOf(el: Element): DOMRect {
  const d = (el as HTMLElement).dataset;
  if (d.widget === undefined) return { left: 0, top: 0, width: 1176, height: 600 } as DOMRect;
  const [x, y, w, h] = [d.x, d.y, d.w, d.h].map(Number) as [number, number, number, number];
  return {
    left: x * (COL + GAP),
    top: y * (ROW + GAP),
    width: w * COL + (w - 1) * GAP,
    height: h * ROW + (h - 1) * GAP,
  } as DOMRect;
}

function Board() {
  const [items, setItems] = useState(defaultLayout(false));
  const grid = useRef<HTMLDivElement>(null);
  const g = useGridInteraction({
    items,
    onChange: (next) => {
      kept = next;
      setItems(next);
    },
    grid,
    t,
  });
  return (
    <div ref={grid} style={{ columnGap: `${GAP}px` }}>
      {g.items.map((i) => (
        <section key={i.id} data-widget={i.id} data-x={i.x} data-y={i.y} data-w={i.w} data-h={i.h}>
          <button type="button" aria-label={`move ${i.id}`} {...g.gripProps(i.id)} />
          <button type="button" aria-label={`resize ${i.id}`} {...g.resizeProps(i.id)} />
        </section>
      ))}
      {g.ghost ? (
        <p data-testid="ghost">{`${g.ghost.x},${g.ghost.y},${g.ghost.w},${g.ghost.h}`}</p>
      ) : null}
      <p data-testid="live">{g.live}</p>
    </div>
  );
}

const get = (id: string) => kept.find((i) => i.id === id) as LayoutItem;
const real = Element.prototype.getBoundingClientRect;
beforeEach(() => {
  kept = defaultLayout(false);
  Element.prototype.getBoundingClientRect = function (this: Element) {
    return rectOf(this);
  };
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get: () => 1176,
  });
});
afterEach(() => {
  Element.prototype.getBoundingClientRect = real;
});

describe("the grid's handles", () => {
  it("an arrow on the handle moves the widget one cell and says where it is (criterion 2)", () => {
    render(<Board />);
    const grip = screen.getByRole("button", { name: "move stats" });
    grip.focus();
    fireEvent.keyDown(grip, { key: "ArrowLeft" });
    expect(get("stats").x).toBe(8);
    expect(noOverlap(kept)).toBe(true);
    expect(screen.getByTestId("live").textContent).toBe("Statistics: column 9, row 1");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "move stats" }));
  });

  it("Shift with an arrow resizes the widget and says its size", () => {
    render(<Board />);
    fireEvent.keyDown(screen.getByRole("button", { name: "move balance" }), {
      key: "ArrowRight",
      shiftKey: true,
    });
    expect(get("balance")).toMatchObject({ w: 7, h: 3 });
    expect(screen.getByTestId("live").textContent).toBe("Total balance: 7 × 3");
  });

  it("1. dragging top by its handle moves it up, the ghost shows the cell, nothing overlaps", () => {
    render(<Board />);
    const grip = screen.getByRole("button", { name: "move top" });
    fireEvent.pointerDown(grip, { clientX: 24, clientY: 308, pointerId: 1 });
    fireEvent.pointerMove(document, { clientX: 90, clientY: 36, pointerId: 1 });
    expect(screen.getByTestId("ghost").textContent).toBe("1,0,3,3");
    const tile = grip.closest("section") as HTMLElement;
    expect(tile.style.transform).toBe("translate(66px, -272px)");
    expect(tile.dataset.y).toBe("3");
    fireEvent.pointerUp(document, { pointerId: 1 });
    expect(get("top")).toMatchObject({ x: 1, y: 0 });
    expect(noOverlap(kept)).toBe(true);
    expect(screen.queryByTestId("ghost")).toBeNull();
    expect(tile.style.transform).toBe("");
  });

  it("2. dragging the corner of quotes resizes it within its bounds", () => {
    render(<Board />);
    const handle = screen.getByRole("button", { name: "resize quotes" });
    fireEvent.pointerDown(handle, { clientX: 880, clientY: 270, pointerId: 2 });
    fireEvent.pointerMove(document, { clientX: 760, clientY: 390, pointerId: 2 });
    fireEvent.pointerUp(document, { pointerId: 2 });
    expect(get("quotes")).toMatchObject({ w: 3, h: 4 });
    expect(noOverlap(kept)).toBe(true);
  });

  it("a press without a move changes nothing", () => {
    render(<Board />);
    const start = structuredClone(kept);
    const grip = screen.getByRole("button", { name: "move top" });
    fireEvent.pointerDown(grip, { clientX: 24, clientY: 308, pointerId: 3 });
    fireEvent.pointerUp(document, { pointerId: 3 });
    expect(kept).toEqual(start);
  });
});
