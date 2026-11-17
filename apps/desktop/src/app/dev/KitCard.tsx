import type { ReactNode } from "react";
import { Card } from "../../ui/Card";
import { cls } from "../../ui/cls";
import styles from "./Kit.module.css";

/** A titled card of the dev pages: the Card of the interface (C06). */
export function KitCard(props: { title: string; children: ReactNode }) {
  return <Card title={props.title}>{props.children}</Card>;
}

export function KitRow(props: { children: ReactNode; column?: boolean }) {
  return <div className={cls(styles.row, props.column && styles.col)}>{props.children}</div>;
}
