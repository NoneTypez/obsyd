import { fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { createSelectionStore } from "./selection";
import { COLUMNS, type Item, renderTable } from "./Table.testing";

const MANY: Item[] = Array.from({ length: 5000 }, (_, i) => ({
  id: `m${i}`,
  label: `Wallet ${i}`,
  count: i % 97,
  balance: BigInt(i * 7),
}));

// jsdom has no layout: give every element the size of a 600 px window and a 41 px row.
beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
    configurable: true,
    get() {
      return this.tagName === "TR" ? 41 : 600;
    },
  });
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, value: 900 });
  HTMLElement.prototype.getBoundingClientRect = function rect() {
    const height = this.tagName === "TR" ? 41 : 600;
    return {
      width: 900,
      height,
      top: 0,
      left: 0,
      bottom: height,
      right: 900,
      x: 0,
      y: 0,
    } as DOMRect;
  };
});

const bodyRows = () => document.querySelectorAll("tbody tr[data-id]");

describe("virtualization (Q09): 5 000 rows", () => {
  it("renders only the rows near the window, not all 5 000", () => {
    renderTable({ rows: MANY });
    expect(bodyRows().length).toBeGreaterThan(5);
    expect(bodyRows().length).toBeLessThan(60);
  });

  it("tells assistive technology the true size and place of the rows", () => {
    renderTable({ rows: MANY });
    // 5 000 data rows and the header row.
    expect(screen.getByRole("table", { name: "Items" })).toHaveAttribute("aria-rowcount", "5001");
    expect(bodyRows()[0]).toHaveAttribute("aria-rowindex", "2");
  });

  it("keeps the height of the rows that are not drawn, so the scrollbar is true", () => {
    renderTable({ rows: MANY });
    const spacers = [...document.querySelectorAll<HTMLElement>("tr[data-spacer]")];
    expect(spacers).toHaveLength(2);
    const total = spacers.reduce((sum, row) => sum + Number.parseFloat(row.style.height || "0"), 0);
    expect(total).toBeGreaterThan(41 * 4900);
  });

  it("selects all 5 000 from the header box, though only a few are drawn", () => {
    const store = createSelectionStore();
    renderTable({ rows: MANY, selection: store });
    fireEvent.click(screen.getByRole("checkbox", { name: "Select all items" }));
    expect(store.getState().ids.size).toBe(5000);
  });

  it("sorts all 5 000, not just the drawn rows", () => {
    renderTable({ rows: MANY });
    fireEvent.click(screen.getByRole("button", { name: COLUMNS[2]?.header ?? "" }));
    fireEvent.click(screen.getByRole("button", { name: COLUMNS[2]?.header ?? "" }));
    expect(bodyRows()[0]).toHaveAttribute("data-id", "m4999");
  });
});
