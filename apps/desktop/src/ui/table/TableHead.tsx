import type { RowData, SortingState } from "@tanstack/react-table";
import { Checkbox } from "../Checkbox";
import { cls } from "../cls";
import { Icon } from "../Icon";
import styles from "./Table.module.css";
import type { TableColumn } from "./types";

export interface SelectAllState {
  label: string;
  checked: boolean;
  indeterminate: boolean;
  onChange: () => void;
}

function sortState(sorting: SortingState, id: string) {
  const entry = sorting.find((item) => item.id === id);
  if (!entry) return "none";
  return entry.desc ? "descending" : "ascending";
}

/** The header row: sortable columns are buttons (so Enter and Space work), the others are plain text. */
export function TableHead<Row extends RowData>(props: {
  columns: TableColumn<Row>[];
  sorting: SortingState;
  onSort: (id: string) => void;
  selectAll?: SelectAllState;
  hasMenu: boolean;
}) {
  const { columns, sorting, onSort, selectAll, hasMenu } = props;
  return (
    <thead>
      <tr aria-rowindex={1}>
        {selectAll ? (
          <th className={cls(styles.head, styles.checkCol)}>
            <Checkbox
              id="table-select-all"
              aria-label={selectAll.label}
              checked={selectAll.checked}
              indeterminate={selectAll.indeterminate}
              onChange={selectAll.onChange}
            />
          </th>
        ) : null}
        {columns.map((column) => (
          <th
            key={column.id}
            scope="col"
            aria-sort={
              column.head?.sort ?? (column.sort ? sortState(sorting, column.id) : undefined)
            }
            style={column.width ? { width: column.width } : undefined}
            className={cls(styles.head, column.align === "end" && styles.end)}
          >
            {column.head ? (
              column.head.content
            ) : column.sort ? (
              <button
                type="button"
                className={cls(styles.sortBtn)}
                onClick={() => onSort(column.id)}
              >
                <span>{column.header}</span>
                <Icon name="chevron-down" size="sm" />
              </button>
            ) : (
              column.header
            )}
          </th>
        ))}
        {hasMenu ? <th className={cls(styles.head, styles.menuCol)} /> : null}
      </tr>
    </thead>
  );
}
