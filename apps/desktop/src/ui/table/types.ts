import type { RowData } from "@tanstack/react-table";
import type { ReactNode } from "react";
import type { MenuEntry } from "../Menu";
import type { SelectionStore } from "./selection";
import type { SortKind, SortValue } from "./sorting";

export interface TableColumn<Row extends RowData> {
  /** Stable id of the column (the sort state refers to it). */
  id: string;
  /** The header text, already translated. */
  header: string;
  cell: (row: Row) => ReactNode;
  /** Present: the column can be sorted by this value (`null` sorts last in both directions). */
  sort?: { kind: SortKind; value: (row: Row) => SortValue | null };
  /** Numbers and money are right-aligned. */
  align?: "end";
  /** Cut the cell at `--cell-max` and show the whole text as its `title`. */
  title?: (row: Row) => string;
  /** The column that takes the spare width; its cell is cut instead of pushing the others. */
  grow?: boolean;
  /** Its share of the table's width (`"22%"`) in a table with `layout="fixed"` (prototype .tbl--fixed). */
  width?: string;
  /** A header the page draws itself (the journal's time: an order the core reads in, L01), and that order. */
  head?: { content: ReactNode; sort?: "ascending" | "descending" };
}

export interface TableLabels<Row extends RowData> {
  /** Name of the header box that selects every row, e.g. "Select all wallets". */
  selectAll: string;
  /** Name of the box of one row, e.g. "Select Farm 014". */
  row: (row: Row) => string;
  /** Name of the «⋯» button of a row. */
  menu: string;
  /** Name of the selection bar (a toolbar). */
  selection: string;
  /** The count in the selection bar, e.g. "3 selected". */
  selected: (count: number) => string;
}

// A table without a name cannot be understood by assistive technology: the types ask for one.
type TableName =
  | { "aria-label": string; "aria-labelledby"?: undefined }
  | { "aria-labelledby": string; "aria-label"?: undefined };

export type TableProps<Row extends RowData> = TableName & {
  columns: TableColumn<Row>[];
  rows: Row[];
  getRowId: (row: Row) => string;
  labels: TableLabels<Row>;
  /** Present: every row has a checkbox, and the store is the one source of truth for the selection. */
  selection?: SelectionStore;
  /** Present: every row has a «⋯» button and a right-click menu with the same items. */
  menu?: (row: Row) => MenuEntry[];
  /** The actions of the selection bar, after the count; the bar opens while something is selected. */
  selectionBar?: (count: number) => ReactNode;
  /** What follows the rows inside the scrolled area (a hint, a note: the exchange card, E03). */
  after?: ReactNode;
  /** The id of a row whose menu stands open when the table first shows (a reference state). Read once. */
  menuOpen?: string;
  /** Called when the menu of a row opens, after the row has selected itself: the page reads what the menu needs. */
  onMenuOpen?: (row: Row) => void;
  /** `fixed`: the columns keep the widths they name, a cell is cut instead of widening its column (E05). */
  layout?: "fixed";
  /** The table stands flush with its card: no padding around the rows (the run card's targets, RN04). */
  flush?: boolean;
  /** The sort the table opens in (a sortable column id); the header clicks go on from it. Read once. */
  initialSort?: { id: string; desc: boolean };
};
