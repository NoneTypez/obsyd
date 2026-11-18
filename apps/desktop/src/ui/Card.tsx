import { type ReactNode, useId } from "react";
import { cls } from "./cls";
import styles from "./Layout.module.css";
import { useScrollFade } from "./useScrollFade";

/** A card: a titled region with a body that scrolls inside and fades its cut rows. */
export function Card(props: { title: string; children: ReactNode; className?: string }) {
  const titleId = useId();
  const { ref, check } = useScrollFade();
  return (
    <section aria-labelledby={titleId} className={cls(styles.card, props.className)}>
      <h2 id={titleId} className={cls(styles.cardTitle)}>
        {props.title}
      </h2>
      <div ref={ref} onScroll={check} className={cls(styles.scroll)}>
        {props.children}
      </div>
    </section>
  );
}
