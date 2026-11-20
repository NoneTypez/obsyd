import type { ReactNode } from "react";
import styles from "./Banner.module.css";
import { cls } from "./cls";
import { Icon } from "./Icon";

/**
 * A warning over the content: an icon, the text and an optional action (for example «Retry»). With a `title` the
 * text is two paragraphs, the title in bold (the import report's «Delete the source file?»).
 */
export function Banner(props: { children: ReactNode; title?: string; action?: ReactNode }) {
  return (
    <div role="status" className={cls(styles.banner)}>
      <Icon name="alert" className={styles.icon} />
      {props.title === undefined ? (
        <p className={cls(styles.text)}>{props.children}</p>
      ) : (
        <div className={cls(styles.text)}>
          <p>
            <b>{props.title}</b>
          </p>
          <p>{props.children}</p>
        </div>
      )}
      {props.action}
    </div>
  );
}
