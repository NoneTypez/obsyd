import { type ReactNode, useId } from "react";
import { cls } from "./cls";
import styles from "./Layout.module.css";

/** A titled group inside a card or a page. */
export function Section(props: { title: string; children: ReactNode }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className={cls(styles.section)}>
      <h3 id={titleId} className={cls(styles.sectionTitle)}>
        {props.title}
      </h3>
      {props.children}
    </section>
  );
}
