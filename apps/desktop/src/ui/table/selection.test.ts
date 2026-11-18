import { describe, expect, it, vi } from "vitest";
import { createSelectionStore } from "./selection";

describe("selection store", () => {
  it("starts empty and toggles a row on and off", () => {
    const store = createSelectionStore();
    expect(store.getState().ids.size).toBe(0);
    store.getState().toggle("w1");
    expect([...store.getState().ids]).toEqual(["w1"]);
    store.getState().toggle("w1");
    expect(store.getState().ids.size).toBe(0);
  });

  it("selects every given row and clears them", () => {
    const store = createSelectionStore();
    store.getState().setAll(["a", "b", "c"]);
    expect(store.getState().ids.size).toBe(3);
    store.getState().clear();
    expect(store.getState().ids.size).toBe(0);
  });

  it("selects one row alone, dropping the others", () => {
    const store = createSelectionStore();
    store.getState().setAll(["a", "b"]);
    store.getState().only("c");
    expect([...store.getState().ids]).toEqual(["c"]);
  });

  it("drops ids that left the data and keeps the rest", () => {
    const store = createSelectionStore();
    store.getState().setAll(["a", "b", "c"]);
    store.getState().retain(["b", "c", "d"]);
    expect([...store.getState().ids].sort()).toEqual(["b", "c"]);
  });

  it("does not notify when nothing changed", () => {
    const store = createSelectionStore();
    store.getState().setAll(["a"]);
    const listener = vi.fn();
    store.subscribe(listener);
    store.getState().retain(["a", "b"]);
    store.getState().only("a");
    expect(listener).not.toHaveBeenCalled();
  });

  it("creates a new set on every change so readers see it", () => {
    const store = createSelectionStore();
    const before = store.getState().ids;
    store.getState().toggle("a");
    expect(store.getState().ids).not.toBe(before);
    expect(before.size).toBe(0);
  });
});
