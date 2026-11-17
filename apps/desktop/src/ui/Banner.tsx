import type { ReactNode } from "react";
import styles from "./Banner.module.css";
import { cls } from "./cls";
import { Icon } from "./Icon";

/** A warning over the content: an icon, the text and an optional action (for example «Retry»). */
export function Banner(props: { children: ReactNode; action?: ReactNode }) {
  return (
    <div role="status" className={cls(styles.banner)}>
      <Icon name="alert" className={styles.icon} />
      <p className={cls(styles.text)}>{props.children}</p>
      {props.action}
    </div>
  );
}
