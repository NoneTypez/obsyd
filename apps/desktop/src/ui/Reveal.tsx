import type { CSSProperties, ReactNode } from "react";
import { cls } from "./cls";
import styles from "./Reveal.module.css";

/** What a revealed secret belongs to: short rows of a term and a bold value (kit `.sumbox`). */
export function SumBox(props: { rows: { key: string; value: ReactNode }[] }) {
  return (
    <dl className={cls(styles.sumbox)}>
      {props.rows.map((row) => (
        <div key={row.key}>
          <dt>{row.key}</dt>
          <dd>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A bar that empties over `seconds`: the time a revealed secret has left (kit `.drain`). Decorative. */
export function Drain(props: { seconds: number }) {
  const style = { "--drain": `${props.seconds}s` } as CSSProperties;
  return <div className={cls(styles.drain)} style={style} aria-hidden="true" />;
}

/** The revealed value in one block that selects whole (kit `.keybox`). */
export function KeyBox(props: { value: string; label: string }) {
  return (
    <div className={cls(styles.keybox)} role="group" aria-label={props.label}>
      {props.value}
    </div>
  );
}
