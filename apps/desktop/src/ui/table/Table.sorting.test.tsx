import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { order, renderTable } from "./Table.testing";

const header = (name: string) => screen.getByRole("columnheader", { name });
const sortButton = (name: string) => screen.getByRole("button", { name });

describe("table sorting (05-Interactions: aria-sort, focus kept, numeric and stable)", () => {
  it("marks sortable headers with aria-sort=none and leaves the others without it", () => {
    renderTable();
    expect(header("Label")).toHaveAttribute("aria-sort", "none");
    expect(header("Balance")).toHaveAttribute("aria-sort", "none");
    expect(header("Note")).not.toHaveAttribute("aria-sort");
    expect(order()).toEqual(["r1", "r2", "r3", "r4"]);
  });

  it("opens in the sort a page asks for, and the clicks go on from there", () => {
    renderTable({ initialSort: { id: "balance", desc: true } });
    expect(header("Balance")).toHaveAttribute("aria-sort", "descending");
    expect(order()).toEqual(["r4", "r1", "r2", "r3"]);
    fireEvent.click(sortButton("Balance"));
    expect(header("Balance")).toHaveAttribute("aria-sort", "none");
    expect(order()).toEqual(["r1", "r2", "r3", "r4"]);
  });

  it("cycles ascending, descending, none on repeated clicks", () => {
    renderTable();
    fireEvent.click(sortButton("Label"));
    expect(header("Label")).toHaveAttribute("aria-sort", "ascending");
    expect(order()).toEqual(["r2", "r4", "r3", "r1"]);
    fireEvent.click(sortButton("Label"));
    expect(header("Label")).toHaveAttribute("aria-sort", "descending");
    expect(order()).toEqual(["r1", "r3", "r4", "r2"]);
    fireEvent.click(sortButton("Label"));
    expect(header("Label")).toHaveAttribute("aria-sort", "none");
    expect(order()).toEqual(["r1", "r2", "r3", "r4"]);
  });

  it("sorts one column at a time", () => {
    renderTable();
    fireEvent.click(sortButton("Label"));
    fireEvent.click(sortButton("Count"));
    expect(header("Label")).toHaveAttribute("aria-sort", "none");
    expect(header("Count")).toHaveAttribute("aria-sort", "ascending");
  });

  it("sorts numbers as numbers, not as text", () => {
    renderTable();
    fireEvent.click(sortButton("Count"));
    // Text order would put 10 before 2 and 9; the number order is 2, 9, 10, 10.
    expect(order()).toEqual(["r3", "r1", "r2", "r4"]);
  });

  it("sorts BigInt money exactly and keeps ties in the order of the data both ways", () => {
    renderTable();
    fireEvent.click(sortButton("Balance"));
    expect(order()).toEqual(["r2", "r3", "r1", "r4"]);
    fireEvent.click(sortButton("Balance"));
    expect(order()).toEqual(["r4", "r1", "r2", "r3"]);
  });

  it("keeps the focus on the header button after sorting", () => {
    renderTable();
    const button = sortButton("Count");
    button.focus();
    fireEvent.click(button);
    expect(document.activeElement).toBe(button);
    expect(sortButton("Count")).toBe(button);
    fireEvent.click(button);
    expect(document.activeElement).toBe(button);
  });

  it("is a real button, so Enter and Space work from the keyboard", () => {
    renderTable();
    expect(sortButton("Label").tagName).toBe("BUTTON");
    expect(sortButton("Label")).toHaveAttribute("type", "button");
  });
});
