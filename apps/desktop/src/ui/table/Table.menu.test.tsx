import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { MenuEntry } from "../Menu";
import { createSelectionStore } from "./selection";
import { type Item, renderTable } from "./Table.testing";

const menu = (row: Item): MenuEntry[] => [
  { label: `Edit ${row.label}` },
  "separator",
  { label: "Delete", danger: true },
];

const moreButton = (n: number) => screen.getAllByRole("button", { name: "More actions" })[n];
const rowOf = (id: string) => document.querySelector(`tr[data-id="${id}"]`) as HTMLElement;

describe("row menu: the button, the right click and the keyboard show one list", () => {
  it("puts a «⋯» button with a name on every row when a menu is given", () => {
    renderTable({ menu });
    expect(screen.getAllByRole("button", { name: "More actions" })).toHaveLength(4);
  });

  it("shows the list of one row open from the start when asked (a reference state)", async () => {
    renderTable({ menu, menuOpen: "r3" });
    expect(await screen.findByRole("menuitem", { name: "Edit Charlie" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Edit alpha" })).toBeNull();
  });

  it("draws what comes after the rows inside the scrolled area", () => {
    renderTable({ after: <p>after the rows</p> });
    const after = screen.getByText("after the rows");
    expect(after.parentElement?.querySelector("table")).not.toBeNull();
  });

  it("opens the list of the row from the button", async () => {
    renderTable({ menu });
    fireEvent.keyDown(moreButton(1) as Element, { key: "Enter" });
    expect(await screen.findByRole("menuitem", { name: "Edit alpha" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Delete" })).toBeInTheDocument();
  });

  it("opens the same list on a right click of the row", async () => {
    renderTable({ menu });
    fireEvent.contextMenu(rowOf("r3"));
    expect(await screen.findByRole("menuitem", { name: "Edit Charlie" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Delete" })).toBeInTheDocument();
  });

  it.each([
    ["Shift+F10", { key: "F10", shiftKey: true }],
    ["the Menu key", { key: "ContextMenu" }],
  ])("opens the same list on %s over a control of the row", async (_name, key) => {
    renderTable({ menu });
    fireEvent.keyDown(moreButton(2) as Element, key);
    expect(await screen.findByRole("menuitem", { name: "Edit Charlie" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Delete" })).toBeInTheDocument();
  });

  it("gives the focus back to the control the menu was opened from with the keyboard", async () => {
    renderTable({ menu });
    const button = moreButton(1) as HTMLElement;
    button.focus();
    fireEvent.keyDown(button, { key: "F10", shiftKey: true });
    const item = await screen.findByRole("menuitem", { name: "Edit alpha" });
    await waitFor(() => expect(document.activeElement).toBe(item));
    fireEvent.keyDown(item, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(button));
  });

  it("does not take F10 without Shift", () => {
    renderTable({ menu });
    fireEvent.keyDown(moreButton(0) as Element, { key: "F10" });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("runs the chosen item", async () => {
    const onSelect = vi.fn();
    renderTable({ menu: () => [{ label: "Run", onSelect }] });
    fireEvent.contextMenu(rowOf("r1"));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Run" }));
    await waitFor(() => expect(onSelect).toHaveBeenCalledTimes(1));
  });

  it("selects an unselected row alone when its menu opens", async () => {
    const store = createSelectionStore();
    store.getState().setAll(["r1", "r2"]);
    renderTable({ menu, selection: store });
    fireEvent.contextMenu(rowOf("r4"));
    await screen.findByRole("menuitem", { name: "Delete" });
    expect([...store.getState().ids]).toEqual(["r4"]);
  });

  it("keeps the selection when the menu opens on a selected row", async () => {
    const store = createSelectionStore();
    store.getState().setAll(["r1", "r2"]);
    renderTable({ menu, selection: store });
    fireEvent.keyDown(moreButton(1) as Element, { key: "Enter" });
    await screen.findByRole("menuitem", { name: "Delete" });
    expect([...store.getState().ids].sort()).toEqual(["r1", "r2"]);
  });

  it("tells the page which row a menu opened on, after the row has selected itself", async () => {
    const selection = createSelectionStore();
    const seen: [string, string[]][] = [];
    renderTable({
      menu,
      selection,
      onMenuOpen: (row) => seen.push([row.id, [...selection.getState().ids]]),
    });
    fireEvent.contextMenu(rowOf("r4"));
    await screen.findByRole("menu");
    expect(seen).toEqual([["r4", ["r4"]]]);
  });

  it("has no «⋯» button without a menu", () => {
    renderTable();
    expect(screen.queryAllByRole("button", { name: "More actions" })).toHaveLength(0);
  });
});
