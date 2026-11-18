import { describe, expect, it } from "vitest";
import { Table } from "./Table";
import { COLUMNS, ITEMS, type Item } from "./Table.testing";

const LABELS = {
  selectAll: "Select all",
  row: (row: Item) => row.label,
  menu: "More actions",
  selection: "Selection actions",
  selected: (count: number) => String(count),
};

// The checks are in the types: `tsc -b` (part of `pnpm check`) fails when a directive below is not needed.
describe("the name of a table is required by its types", () => {
  it("accepts aria-label or aria-labelledby and nothing else", () => {
    const named = [
      <Table<Item>
        key="a"
        aria-label="Items"
        columns={COLUMNS}
        rows={ITEMS}
        getRowId={(r) => r.id}
        labels={LABELS}
      />,
      <Table<Item>
        key="b"
        aria-labelledby="h1"
        columns={COLUMNS}
        rows={ITEMS}
        getRowId={(r) => r.id}
        labels={LABELS}
      />,
    ];
    expect(named).toHaveLength(2);
    const nameless = (
      // @ts-expect-error a table without a name does not compile
      <Table<Item> columns={COLUMNS} rows={ITEMS} getRowId={(r) => r.id} labels={LABELS} />
    );
    expect(nameless).toBeTruthy();
  });
});
