import type { ReactNode } from "react";
import { cls } from "./cls";
import { Icon, type IconName } from "./Icon";
import styles from "./States.module.css";

export interface EmptyProps {
  title: string;
  text?: string;
  icon?: IconName;
  action?: ReactNode;
  /** Centred, for a whole page or a chart; otherwise aligned to the start of a card. */
  center?: boolean;
}

/** Nothing to show yet: an icon, a title, an optional text and an action. */
export function EmptyState(props: EmptyProps) {
  return (
    <div className={cls(styles.empty, props.center && styles.center)}>
      {props.icon ? <Icon name={props.icon} /> : null}
      <p className={cls(styles.title)}>{props.title}</p>
      {props.text ? <p>{props.text}</p> : null}
      {props.action}
    </div>
  );
}
