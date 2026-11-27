import type { ReactNode } from "react";
import { cls } from "../../../ui/cls";
import styles from "./NewRun.module.css";

/** A figure under its name (prototype profiles.css `.pf__stat`). */
export function Stat(props: { label: string; value: ReactNode }) {
  return (
    <div className={cls(styles.stat)}>
      <span className={cls(styles.muted)}>{props.label}</span>
      <strong className={cls(styles.big)}>{props.value}</strong>
    </div>
  );
}
