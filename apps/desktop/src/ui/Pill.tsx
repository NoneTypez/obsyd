import type { ReactNode } from "react";
import { cls } from "./cls";
import { Icon, type IconName } from "./Icon";
import styles from "./Pill.module.css";

export type PillKind = "run" | "done" | "failed" | "stopped" | "queued";

const ICONS: Record<PillKind, IconName> = {
  run: "runs",
  done: "check",
  failed: "alert",
  stopped: "stop",
  queued: "clock",
};

/** A status pill: the icon and the word always come with the colour. */
export function Pill(props: { kind: PillKind; icon?: IconName; children: ReactNode }) {
  return (
    <span className={cls(styles.pill)} data-kind={props.kind}>
      <Icon name={props.icon ?? ICONS[props.kind]} size="sm" className={styles.icon} />
      {props.children}
    </span>
  );
}
