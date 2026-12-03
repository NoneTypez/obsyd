import { describe, expect, it } from "vitest";
import {
  addWidget,
  COLS,
  compact,
  firstFree,
  type LayoutItem,
  noOverlap,
  place,
  removeWidget,
  resizeTo,
  rows,
  sizeClass,
} from "./layout-engine";
import { prototypeLayout } from "./prototype-layout.testing";
import { defaultLayout, WIDGET_IDS } from "./widget-specs";

const get = (items: readonly LayoutItem[], id: string) =>
  items.find((i) => i.id === id) as LayoutItem;

/** A small seeded generator (mulberry32), so the comparison with the prototype is the same on every run. */
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("layout engine: the prototype's rules", () => {
  it("pushes an overlapped widget down below the one placed, then compacts upwards", () => {
    const next = place(defaultLayout(false), "top", 1, 0);
    expect(get(next, "top")).toMatchObject({ x: 1, y: 0 });
    expect(get(next, "balance").y).toBe(3);
    expect(get(next, "work").y).toBe(6);
    expect(noOverlap(next)).toBe(true);
  });

  it("clamps a placement inside the 12 columns and above row 0", () => {
    const next = place(defaultLayout(false), "quotes", 11, -4, 30, 0);
    expect(get(next, "quotes")).toMatchObject({ x: 0, y: 0, w: COLS, h: 1 });
  });

  it("leaves the layout as it was for an unknown widget, and never changes its input", () => {
    const start = defaultLayout(false);
    const copy = structuredClone(start);
    expect(place(start, "nothing", 0, 0)).toEqual(start);
    place(start, "top", 6, 0);
    expect(start).toEqual(copy);
  });

  it("pulls widgets up into free rows", () => {
    const items = [
      { id: "a", x: 0, y: 4, w: 3, h: 2 },
      { id: "b", x: 0, y: 9, w: 3, h: 1 },
    ];
    expect(compact(items).map((i) => i.y)).toEqual([0, 2]);
    expect(rows(compact(items))).toBe(3);
  });

  it("finds the first free cell row by row", () => {
    expect(firstFree(defaultLayout(false), 3, 3)).toEqual({ x: 0, y: 6 });
    expect(firstFree([{ id: "a", x: 0, y: 0, w: 4, h: 2 }], 3, 2)).toEqual({ x: 4, y: 0 });
  });

  it("names a size by its width", () => {
    expect([3, 4, 6, 7, 12].map(sizeClass)).toEqual(["s", "m", "m", "l", "l"]);
  });

  it("matches the prototype's place, compact and firstFree on 400 random operations", () => {
    const next = random(104);
    let ours: LayoutItem[] = defaultLayout(false);
    const ids = ours.map((i) => i.id);
    for (let step = 0; step < 400; step++) {
      const id = ids[Math.floor(next() * ids.length)] as string;
      const [x, y, w, h] = [next() * 14 - 1, next() * 10 - 1, next() * 13, next() * 7].map(
        Math.floor,
      );
      const theirs = prototypeLayout.place(structuredClone(ours), id, x, y, w, h);
      ours = place(ours, id, x, y, w, h);
      expect(ours).toEqual(theirs);
      expect(noOverlap(ours)).toBe(true);
      expect(firstFree(ours, 3, 3)).toEqual(prototypeLayout.firstFree(ours, 3, 3));
    }
  });
});

describe("layout engine: scenarios of interact.mjs", () => {
  it("3. the size menu sets balance to 8×3 without overlaps", () => {
    const next = resizeTo(defaultLayout(false), "balance", 8, 3);
    expect(get(next, "balance")).toMatchObject({ w: 8, h: 3 });
    expect(noOverlap(next)).toBe(true);
  });

  it("4. a removed widget is offered again and comes back on a free place", () => {
    const without = removeWidget(defaultLayout(false), "log");
    expect(without.some((i) => i.id === "log")).toBe(false);
    expect(WIDGET_IDS.filter((id) => !without.some((i) => i.id === id))).toContain("log");
    const back = addWidget(without, "log");
    expect(get(back, "log")).toMatchObject({ x: 9, y: 3, w: 3, h: 3 });
    expect(noOverlap(back)).toBe(true);
  });

  it("adds a widget once only", () => {
    const start = defaultLayout(false);
    expect(addWidget(start, "balance")).toEqual(start);
  });
});
