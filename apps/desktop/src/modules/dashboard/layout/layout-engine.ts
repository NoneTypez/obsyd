import { specOf } from "./widget-specs";

// The dashboard grid (port of prototype `layout.js`, ADR 0104): 12 columns, rows as tall as the grid needs.
// Placing a widget pushes every widget it overlaps down below it (and what those overlap, in turn), then
// every widget is pulled up as far as it goes. Functions never change their input: each returns a new list.

export interface LayoutItem {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export const COLS = 12;

/** Rows `firstFree` looks through before it puts a widget under the whole layout. */
const FREE_SEARCH_ROWS = 60;
/** The prototype's guard against a push that never ends. */
const PUSH_GUARD = 200;

type Box = Pick<LayoutItem, "x" | "y" | "w" | "h">;

export const overlaps = (a: Box, b: Box): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const clone = (items: readonly LayoutItem[]): LayoutItem[] => items.map((i) => ({ ...i }));

function compactInPlace(items: LayoutItem[]): LayoutItem[] {
  const placed: LayoutItem[] = [];
  for (const it of [...items].sort((a, b) => a.y - b.y || a.x - b.x)) {
    while (it.y > 0 && !placed.some((p) => overlaps({ ...it, y: it.y - 1 }, p))) it.y--;
    placed.push(it);
  }
  return items;
}

/** Every widget pulled up as far as it goes, top rows first; the order of the list is kept. */
export function compact(items: readonly LayoutItem[]): LayoutItem[] {
  return compactInPlace(clone(items));
}

function pushDown(list: LayoutItem[], me: LayoutItem): void {
  const queue = [me];
  let guard = 0;
  while (queue.length > 0 && guard++ < PUSH_GUARD) {
    const m = queue.shift() as LayoutItem;
    const hit = list.filter((o) => o !== m && overlaps(o, m)).sort((a, b) => a.y - b.y);
    for (const o of hit) {
      o.y = m.y + m.h;
      queue.push(o);
    }
  }
}

/** Sets a widget's geometry (an omitted value is kept), pushes what it overlaps down, then compacts. */
export function place(
  items: readonly LayoutItem[],
  id: string,
  x?: number,
  y?: number,
  w?: number,
  h?: number,
): LayoutItem[] {
  const list = clone(items);
  const me = list.find((i) => i.id === id);
  if (!me) return list;
  me.w = Math.max(1, Math.min(COLS, w ?? me.w));
  me.h = Math.max(1, h ?? me.h);
  me.x = Math.max(0, Math.min(COLS - me.w, x ?? me.x));
  me.y = Math.max(0, y ?? me.y);
  pushDown(list, me);
  return compactInPlace(list);
}

/** The size menu: a preset size, placed where the widget stands. */
export function resizeTo(
  items: readonly LayoutItem[],
  id: string,
  w: number,
  h: number,
): LayoutItem[] {
  return place(items, id, undefined, undefined, w, h);
}

/** Rows the layout takes. */
export function rows(items: readonly LayoutItem[]): number {
  return items.reduce((m, i) => Math.max(m, i.y + i.h), 0);
}

/** The first cell, row by row, where a `w`×`h` widget overlaps nothing; under the layout when none is. */
export function firstFree(
  items: readonly LayoutItem[],
  w: number,
  h: number,
): { x: number; y: number } {
  for (let y = 0; y < FREE_SEARCH_ROWS; y++) {
    for (let x = 0; x + w <= COLS; x++) {
      if (!items.some((p) => overlaps({ x, y, w, h }, p))) return { x, y };
    }
  }
  return { x: 0, y: rows(items) };
}

/** «Remove widget»: the rest are compacted. */
export function removeWidget(items: readonly LayoutItem[], id: string): LayoutItem[] {
  return compact(items.filter((i) => i.id !== id));
}

/** «Add» of the gallery: the widget's default size on the first free cell; a widget is on the board once. */
export function addWidget(items: readonly LayoutItem[], id: string): LayoutItem[] {
  if (items.some((i) => i.id === id)) return clone(items);
  const { def } = specOf(id);
  return [...clone(items), { id, ...firstFree(items, def.w, def.h), w: def.w, h: def.h }];
}

/** `data-size` of a widget: its content adapts to small, medium and large widths. */
export function sizeClass(w: number): "s" | "m" | "l" {
  if (w <= 3) return "s";
  return w <= 6 ? "m" : "l";
}

export function noOverlap(items: readonly LayoutItem[]): boolean {
  return items.every((a, i) => items.every((b, j) => i === j || !overlaps(a, b)));
}
