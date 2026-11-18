import { act, fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createSelectionStore, useSelection } from "./selection";
import { order, renderTable } from "./Table.testing";

// What a dialog or a menu elsewhere on the page would show: it reads the same store as the table.
function Outside(props: { store: ReturnType<typeof createSelectionStore> }) {
  const ids = useSelection(props.store);
  return <output aria-label="outside">{[...ids].sort().join(",")}</output>;
}

const rowBox = (label: string) => screen.getByRole("checkbox", { name: `Select ${label}` });
const allBox = () => screen.getByRole("checkbox", { name: "Select all items" });
const bar = () => screen.getByRole("toolbar", { name: "Selection actions", hidden: true });

function setup() {
  const store = createSelectionStore();
  renderTable(
    { selection: store, selectionBar: () => <button type="button">Act</button> },
    <Outside store={store} />,
  );
  return store;
}

describe("row selection: one source of truth", () => {
  it("shows a checkbox per row only when a selection store is given", () => {
    renderTable();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  });

  it("a click on a row box reaches the store and anything else that reads it", () => {
    const store = setup();
    fireEvent.click(rowBox("alpha"));
    fireEvent.click(rowBox("Delta"));
    expect([...store.getState().ids].sort()).toEqual(["r1", "r2"]);
    expect(screen.getByLabelText("outside")).toHaveTextContent("r1,r2");
  });

  it("a change made outside the table shows in its boxes and rows", () => {
    const store = setup();
    act(() => store.getState().only("r3"));
    expect(rowBox("Charlie")).toBeChecked();
    expect(rowBox("alpha")).not.toBeChecked();
    expect(document.querySelector('tr[data-id="r3"]')).toHaveAttribute("data-selected");
  });

  it("selects every row from the header box, shows it half-checked in between, and clears it", () => {
    const store = setup();
    fireEvent.click(allBox());
    expect(store.getState().ids.size).toBe(4);
    expect(allBox()).toBeChecked();
    fireEvent.click(rowBox("alpha"));
    expect((allBox() as HTMLInputElement).indeterminate).toBe(true);
    expect(allBox()).not.toBeChecked();
    fireEvent.click(allBox());
    expect(store.getState().ids.size).toBe(4);
    fireEvent.click(allBox());
    expect(store.getState().ids.size).toBe(0);
  });

  it("opens the selection bar with the count when something is selected, and hides it when not", () => {
    setup();
    expect(bar()).not.toHaveAttribute("data-open");
    expect(bar()).toHaveAttribute("inert");
    fireEvent.click(rowBox("bravo"));
    expect(bar()).toHaveAttribute("data-open");
    expect(bar()).not.toHaveAttribute("inert");
    expect(bar()).toHaveTextContent("1 selected");
    expect(within(bar()).getByRole("button", { name: "Act" })).toBeInTheDocument();
    fireEvent.click(rowBox("bravo"));
    expect(bar()).not.toHaveAttribute("data-open");
  });

  it("keeps the selection when the order changes", () => {
    const store = setup();
    fireEvent.click(rowBox("Charlie"));
    fireEvent.click(screen.getByRole("button", { name: "Count" }));
    expect(order()).toEqual(["r3", "r1", "r2", "r4"]);
    expect([...store.getState().ids]).toEqual(["r3"]);
  });

  it("forgets rows that left the data", () => {
    const store = createSelectionStore();
    store.getState().setAll(["r1", "r2", "gone"]);
    renderTable({ selection: store });
    expect([...store.getState().ids].sort()).toEqual(["r1", "r2"]);
  });
});
