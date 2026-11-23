import type { ReactNode } from "react";
import { renderUi } from "../testing";
import { Table } from "./Table";
import type { TableColumn, TableProps } from "./types";

export interface Item {
  id: string;
  label: string;
  count: number;
  balance: bigint;
}

// r2 and r3 tie on `balance`; r2 and r4 tie on `count`: ties must keep the order of the data.
export const ITEMS: Item[] = [
  { id: "r1", label: "Delta", count: 9, balance: 120n },
  { id: "r2", label: "alpha", count: 10, balance: 5n },
  { id: "r3", label: "Charlie", count: 2, balance: 5n },
  { id: "r4", label: "bravo", count: 10, balance: 300n },
];

export const COLUMNS: TableColumn<Item>[] = [
  {
    id: "label",
    header: "Label",
    cell: (row) => row.label,
    sort: { kind: "text", value: (row) => row.label },
  },
  {
    id: "count",
    header: "Count",
    cell: (row) => String(row.count),
    sort: { kind: "number", value: (row) => row.count },
    align: "end",
  },
  {
    id: "balance",
    header: "Balance",
    cell: (row) => row.balance.toString(),
    sort: { kind: "bigint", value: (row) => row.balance },
    align: "end",
  },
  { id: "note", header: "Note", cell: () => "-" },
];

type Options = Partial<
  Pick<
    TableProps<Item>,
    | "rows"
    | "selection"
    | "menu"
    | "selectionBar"
    | "initialSort"
    | "menuOpen"
    | "onMenuOpen"
    | "after"
  >
>;

export function renderTable(props: Options = {}, extra?: ReactNode) {
  return renderUi(
    <>
      <Table<Item>
        aria-label="Items"
        columns={COLUMNS}
        rows={ITEMS}
        getRowId={(row) => row.id}
        labels={{
          selectAll: "Select all items",
          row: (row) => `Select ${row.label}`,
          menu: "More actions",
          selection: "Selection actions",
          selected: (count) => `${count} selected`,
        }}
        {...props}
      />
      {extra}
    </>,
  );
}

/** The ids of the body rows, top to bottom. */
export function order(): string[] {
  return [...document.querySelectorAll<HTMLElement>("tbody tr[data-id]")].map(
    (row) => row.dataset.id ?? "",
  );
}
