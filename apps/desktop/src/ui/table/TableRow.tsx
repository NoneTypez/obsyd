import type { RowData } from "@tanstack/react-table";
import type { Ref } from "react";
import { Button } from "../Button";
import { Checkbox } from "../Checkbox";
import { cls } from "../cls";
import { ContextMenu, DropdownMenu, type MenuEntry } from "../Menu";
import { openRowMenuOnKey } from "./rowMenuKey";
import styles from "./Table.module.css";
import type { TableColumn, TableLabels } from "./types";
import type { SortedRow } from "./useTableModel";

export interface RowSelection {
  selected: boolean;
  toggle: () => void;
  /** Called when the menu of this row opens: an unselected row becomes the only selected one. */
  ensure: () => void;
}

interface RowProps<Row extends RowData> {
  item: SortedRow<Row>;
  /** Position among the data rows, from 0; the header row is row 1 for assistive technology. */
  index: number;
  columns: TableColumn<Row>[];
  labels: TableLabels<Row>;
  selection?: RowSelection;
  menu?: (row: Row) => MenuEntry[];
  /** The menu of this row stands open when it first shows. */
  menuOpen?: boolean;
  onMenuOpen?: (row: Row) => void;
  measure: Ref<HTMLTableRowElement>;
}

function cellClass<Row extends RowData>(column: TableColumn<Row>) {
  return cls(
    styles.cell,
    column.align === "end" && styles.end,
    column.grow && styles.grow,
    column.title && styles.cut,
  );
}

/** One data row. With a menu it opens on the «⋯» button and on a right click, from the same list. */
export function TableRow<Row extends RowData>(props: RowProps<Row>) {
  const { item, index, columns, labels, selection, menu, measure } = props;
  const row = item.original;
  // An unselected row becomes the only selected one first, so the page reads the selection the menu acts on.
  const opened = (open: boolean) => {
    if (!open) return;
    selection?.ensure();
    props.onMenuOpen?.(row);
  };
  const tr = (
    <tr
      ref={measure}
      data-id={item.id}
      data-index={index}
      data-first={index === 0 ? "" : undefined}
      data-selected={selection?.selected ? "" : undefined}
      aria-rowindex={index + 2}
      onKeyDown={menu ? openRowMenuOnKey : undefined}
      className={cls(styles.row)}
    >
      {selection ? (
        <td className={cls(styles.cell, styles.checkCol)}>
          <Checkbox
            id={`table-row-${item.id}`}
            aria-label={labels.row(row)}
            checked={selection.selected}
            onChange={selection.toggle}
          />
        </td>
      ) : null}
      {columns.map((column) => (
        <td key={column.id} className={cellClass(column)}>
          {column.title ? (
            <span className={cls(styles.ellipsis)} title={column.title(row)}>
              {column.cell(row)}
            </span>
          ) : (
            column.cell(row)
          )}
        </td>
      ))}
      {menu ? (
        <td className={cls(styles.cell, styles.menuCol, styles.end)}>
          <DropdownMenu
            items={menu(row)}
            onOpenChange={opened}
            {...(props.menuOpen ? { defaultOpen: true } : {})}
            trigger={
              <Button iconOnly kind="ghost" size="sm" icon="more" aria-label={labels.menu} />
            }
          />
        </td>
      ) : null}
    </tr>
  );
  if (!menu) return tr;
  return (
    <ContextMenu items={menu(row)} onOpenChange={opened}>
      {tr}
    </ContextMenu>
  );
}
