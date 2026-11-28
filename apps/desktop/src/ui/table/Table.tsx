import type { RowData } from "@tanstack/react-table";
import { useMemo } from "react";
import { cls } from "../cls";
import { useScrollFade } from "../useScrollFade";
import { SelectionBar } from "./SelectionBar";
import styles from "./Table.module.css";
import { TableHead } from "./TableHead";
import { TableRow } from "./TableRow";
import type { TableProps } from "./types";
import { useRowSelection } from "./useRowSelection";
import { useRowWindow } from "./useRowWindow";
import { useTableModel } from "./useTableModel";

// The rows that are not drawn: one row of the height they would take (presentational, not a row to readers).
function Spacer(props: { height: number; span: number }) {
  return (
    // biome-ignore lint/a11y/noInteractiveElementToNoninteractiveRole: a spacer only holds the height of rows that are not drawn; readers must skip it
    <tr data-spacer="" role="presentation" style={{ height: props.height }}>
      <td colSpan={props.span} role="presentation" className={cls(styles.spacer)} />
    </tr>
  );
}

/**
 * The one table of the interface: sortable headers, row selection kept in a store, a selection bar, a row
 * menu, and a window of drawn rows (virtualization) so thousands of rows scroll without delay.
 */
export function Table<Row extends RowData>(props: TableProps<Row>) {
  const { columns, rows, getRowId, labels, menu, selectionBar } = props;
  const model = useTableModel(columns, rows, getRowId, props.initialSort);
  const allIds = useMemo(() => rows.map(getRowId), [rows, getRowId]);
  const chosen = useRowSelection(props.selection, allIds, labels.selectAll);
  const fade = useScrollFade<HTMLDivElement>(model.sorted);
  const win = useRowWindow(model.sorted.length, fade.ref, (i) => model.sorted[i]?.id ?? String(i));
  const span = columns.length + (chosen ? 1 : 0) + (menu ? 1 : 0);

  return (
    <div className={cls(styles.root)}>
      <div
        ref={fade.ref}
        onScroll={fade.check}
        className={cls(styles.scroll)}
        data-flush={props.flush ? "" : undefined}
      >
        <table
          aria-label={props["aria-label"]}
          aria-labelledby={props["aria-labelledby"]}
          aria-rowcount={model.sorted.length + 1}
          data-layout={props.layout}
          className={cls(styles.table, props.layout === "fixed" && styles.fixed)}
        >
          <TableHead
            columns={columns}
            sorting={model.sorting}
            onSort={model.toggleSort}
            hasMenu={menu !== undefined}
            {...(chosen ? { selectAll: chosen.selectAll } : {})}
          />
          <tbody>
            <Spacer height={win.before} span={span} />
            {win.indexes.map((index) => {
              const item = model.sorted[index];
              if (!item) return null;
              return (
                <TableRow
                  key={item.id}
                  item={item}
                  index={index}
                  columns={columns}
                  labels={labels}
                  measure={win.measure}
                  {...(menu ? { menu } : {})}
                  {...(props.menuOpen === item.id ? { menuOpen: true } : {})}
                  {...(props.onMenuOpen ? { onMenuOpen: props.onMenuOpen } : {})}
                  {...(chosen ? { selection: chosen.row(item.id) } : {})}
                />
              );
            })}
            <Spacer height={win.after} span={span} />
          </tbody>
        </table>
        {props.after}
      </div>
      {chosen && selectionBar ? (
        <SelectionBar label={labels.selection} open={chosen.count > 0}>
          <span className={cls(styles.selCount)}>{labels.selected(chosen.count)}</span>
          <span className={cls(styles.selSpace)} />
          {selectionBar(chosen.count)}
        </SelectionBar>
      ) : null}
    </div>
  );
}
