import type { ReactNode } from "react";
import { cls } from "./cls";
import styles from "./Layout.module.css";

/** Rows of a key and its value, as a description list. */
export function KeyValue(props: { rows: { key: string; value: ReactNode }[] }) {
  return (
    <dl className={cls(styles.kv)}>
      {props.rows.map((row) => (
        <div key={row.key}>
          <dt>{row.key}</dt>
          <dd>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}
