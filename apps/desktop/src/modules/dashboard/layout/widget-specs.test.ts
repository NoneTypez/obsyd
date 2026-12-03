import { describe, expect, it } from "vitest";
import { prototypeDefault, prototypeSpec, prototypeWidgetIds } from "./prototype-layout.testing";
import { defaultLayout, isWidgetId, MAX_ROWS, MIN_ROWS, specOf, WIDGET_IDS } from "./widget-specs";

describe("widget specs", () => {
  it("lists the prototype's widgets in its order", () => {
    expect(WIDGET_IDS).toEqual(prototypeWidgetIds());
  });

  it("gives each widget the prototype's sizes, default, min and max", () => {
    for (const id of WIDGET_IDS) {
      const ours = specOf(id);
      const theirs = prototypeSpec(id);
      expect(ours.sizes.map((s) => [s.name, s.w, s.h])).toEqual(theirs.sizes);
      expect([ours.def.w, ours.def.h]).toEqual(theirs.def);
      expect([ours.min.w, ours.min.h]).toEqual(theirs.min);
      expect([ours.max.w, ours.max.h]).toEqual(theirs.max);
      expect(ours.onlyWithData).toBe(theirs.onlyWithData === true);
    }
  });

  it("keeps the prototype's default layouts", () => {
    expect(defaultLayout(false)).toEqual(prototypeDefault("DEFAULT"));
    expect(defaultLayout(true)).toEqual(prototypeDefault("DEFAULT_FUTURES"));
  });

  it("hands out a fresh copy of a default layout", () => {
    const first = defaultLayout(false);
    (first[0] as { x: number }).x = 5;
    expect(defaultLayout(false)[0]?.x).toBe(0);
  });

  it("knows its widgets and the grid's rows", () => {
    expect(isWidgetId("balance")).toBe(true);
    expect(isWidgetId("chart")).toBe(false);
    expect(MIN_ROWS).toBe(6);
    expect(MAX_ROWS).toBe(60);
  });
});
