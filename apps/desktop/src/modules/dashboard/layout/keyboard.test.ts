import { describe, expect, it } from "vitest";
import { CATALOGS } from "../../../core/i18n/catalog";
import { createTranslator } from "../../../core/i18n/translator";
import { announceStep, keyStep } from "./keyboard";
import { type LayoutItem, noOverlap } from "./layout-engine";
import { defaultLayout } from "./widget-specs";

const get = (items: readonly LayoutItem[], id: string) =>
  items.find((i) => i.id === id) as LayoutItem;
const press = (key: string, shiftKey = false) => ({ key, shiftKey });

describe("keyboard on a widget's handle", () => {
  it("6. ArrowLeft moves stats one column left without overlaps (interact.mjs)", () => {
    const start = defaultLayout(false);
    const next = keyStep(start, "stats", press("ArrowLeft")) as LayoutItem[];
    expect(get(next, "stats").x).toBe(get(start, "stats").x - 1);
    expect(noOverlap(next)).toBe(true);
  });

  it("moves by one cell with each arrow", () => {
    const start = defaultLayout(false);
    expect(get(keyStep(start, "top", press("ArrowRight")) as LayoutItem[], "top").x).toBe(1);
    expect(get(keyStep(start, "top", press("ArrowUp")) as LayoutItem[], "top").y).toBe(0);
  });

  it("moves down past the widgets under it, since one row down alone would be pulled back up", () => {
    const start = defaultLayout(false);
    const down = keyStep(start, "balance", press("ArrowDown")) as LayoutItem[];
    expect(get(down, "balance")).toMatchObject({ x: 0, y: 3 });
    expect(get(down, "top").y).toBe(0);
    expect(noOverlap(down)).toBe(true);
  });

  it("leaves a widget at the bottom where it is on ArrowDown", () => {
    const start = defaultLayout(false);
    expect(get(keyStep(start, "log", press("ArrowDown")) as LayoutItem[], "log")).toEqual(
      get(start, "log"),
    );
  });

  it("resizes with Shift inside the widget's bounds", () => {
    const start = defaultLayout(false);
    const wider = keyStep(start, "balance", press("ArrowRight", true)) as LayoutItem[];
    expect(get(wider, "balance")).toMatchObject({ w: 7, h: 3 });
    const taller = keyStep(start, "quotes", press("ArrowDown", true)) as LayoutItem[];
    expect(get(taller, "quotes")).toMatchObject({ w: 3, h: 4 });
    const narrow = keyStep(start, "top", press("ArrowLeft", true)) as LayoutItem[];
    expect(get(narrow, "top")).toMatchObject({ w: 3, h: 3 });
  });

  it("ignores other keys and unknown widgets", () => {
    expect(keyStep(defaultLayout(false), "top", press("Enter"))).toBeNull();
    expect(keyStep(defaultLayout(false), "chart", press("ArrowLeft"))).toBeNull();
  });
});

describe("what a screen reader hears after a step", () => {
  const items = defaultLayout(false);
  it("names the widget and its new cell, counted from 1", () => {
    const t = createTranslator("en", CATALOGS).t;
    expect(announceStep(t, get(items, "stats"), false)).toBe("Statistics: column 10, row 1");
    expect(announceStep(t, get(items, "balance"), true)).toBe("Total balance: 6 × 3");
  });

  it("speaks Russian on a Russian screen", () => {
    const t = createTranslator("ru", CATALOGS).t;
    expect(announceStep(t, get(items, "stats"), false)).toBe(
      `${t("dash.w.stats")}: столбец 10, строка 1`,
    );
    expect(announceStep(t, get(items, "balance"), true)).toBe(`${t("dash.w.balance")}: 6 × 3`);
  });
});
