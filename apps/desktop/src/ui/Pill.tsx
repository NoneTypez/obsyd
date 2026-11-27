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

/**
 * A status pill: the icon and the word always come with the colour. Without a kind it is a neutral tag (the word
 * «Pool» of the wallets list), with no icon and no colour of its own. `icon={null}` drops the icon where the word
 * itself is the status, as the reference wallet history draws it.
 */
export function Pill(props: {
  kind?: PillKind | undefined;
  icon?: IconName | null;
  children: ReactNode;
}) {
  const icon =
    props.icon === null ? undefined : (props.icon ?? (props.kind ? ICONS[props.kind] : undefined));
  return (
    <span className={cls(styles.pill)} data-kind={props.kind}>
      {icon ? <Icon name={icon} size="sm" className={styles.icon} /> : null}
      {props.children}
    </span>
  );
}
