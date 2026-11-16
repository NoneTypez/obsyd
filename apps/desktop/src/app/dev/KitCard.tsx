import type { ReactNode } from "react";
import { cls } from "../../ui/cls";
import styles from "./Kit.module.css";

/** A titled card of the dev pages (a stand-in for the Card of task C06). */
export function KitCard(props: { title: string; children: ReactNode }) {
  return (
    <section className={cls(styles.card)}>
      <h2 className={cls(styles.title)}>{props.title}</h2>
      <div className={cls(styles.scroll, styles.body)}>{props.children}</div>
    </section>
  );
}

export function KitRow(props: { children: ReactNode; column?: boolean }) {
  return <div className={cls(styles.row, props.column && styles.col)}>{props.children}</div>;
}
