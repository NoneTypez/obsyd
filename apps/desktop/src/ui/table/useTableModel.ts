import {
  type ColumnDef,
  createSortedRowModel,
  type RowData,
  rowSortingFeature,
  type SortingState,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import { useMemo, useState } from "react";
import { compareValues, cycleSort, type SortValue } from "./sorting";
import type { TableColumn } from "./types";

// Fixed for the whole app: sorting only. Selection is ours (see selection.ts), not a feature of the library.
const features = tableFeatures({ rowSortingFeature, sortedRowModel: createSortedRowModel() });

function toColumnDef<Row extends RowData>(
  column: TableColumn<Row>,
): ColumnDef<typeof features, Row, unknown> {
  const sort = column.sort;
  return {
    id: column.id,
    header: column.header,
    accessorFn: (row) => (sort ? (sort.value(row) ?? undefined) : undefined),
    enableSorting: sort !== undefined,
    sortUndefined: "last",
    // Ascending only: the library reverses a descending sort itself and keeps ties in the order of the data.
    sortFn: (a, b, id) =>
      sort ? compareValues(sort.kind, a.getValue<SortValue>(id), b.getValue<SortValue>(id)) : 0,
  };
}

export interface SortedRow<Row extends RowData> {
  id: string;
  original: Row;
}

/** The rows in display order and the sort state of the headers. */
export function useTableModel<Row extends RowData>(
  columns: TableColumn<Row>[],
  rows: Row[],
  getRowId: (row: Row) => string,
  initialSort?: { id: string; desc: boolean },
) {
  const [sorting, setSorting] = useState<SortingState>(initialSort ? [initialSort] : []);
  const defs = useMemo(() => columns.map((column) => toColumnDef(column)), [columns]);
  const table = useTable({
    features,
    columns: defs,
    data: rows,
    state: { sorting },
    onSortingChange: setSorting,
    getRowId,
  });
  const sorted: SortedRow<Row>[] = table
    .getRowModel()
    .rows.map((row) => ({ id: row.id, original: row.original }));
  return { sorted, sorting, toggleSort: (id: string) => setSorting(cycleSort(sorting, id)) };
}
