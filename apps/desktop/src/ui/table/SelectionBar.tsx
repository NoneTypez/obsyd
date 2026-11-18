import type { ReactNode } from "react";
import { cls } from "../cls";
import styles from "./Table.module.css";

/** The bar over the table's lower edge: opens while rows are selected; closed, it cannot be reached by Tab. */
export function SelectionBar(props: { label: string; open: boolean; children: ReactNode }) {
  return (
    <div
      role="toolbar"
      aria-label={props.label}
      className={cls(styles.selbar)}
      data-open={props.open ? "" : undefined}
      inert={!props.open}
    >
      {props.children}
    </div>
  );
}
