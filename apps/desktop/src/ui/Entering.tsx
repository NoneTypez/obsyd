import type { ReactNode } from "react";
import { cls } from "./cls";
import styles from "./Layout.module.css";

/**
 * The soft entry of a screen, a tab, a step or an exchange (05-Interactions): a new `id` mounts a new block,
 * whose animation runs once; the same `id` keeps it. Reduced motion turns it off (base.css).
 */
export function Entering(props: {
  id: string;
  children: ReactNode;
  className?: string | undefined;
}) {
  return (
    <div key={props.id} data-entering="" className={cls(styles.entering, props.className)}>
      {props.children}
    </div>
  );
}
