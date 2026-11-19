import { type ReactNode, useId } from "react";
import { cls } from "./cls";
import styles from "./Layout.module.css";
import { useScrollFade } from "./useScrollFade";

/**
 * A card: a region with a body that scrolls inside and fades its cut rows. It is titled, unless its own sections
 * carry the headings (the brand page); `scrollClassName` styles the scroll body.
 */
export function Card(props: {
  title?: string;
  children: ReactNode;
  className?: string;
  scrollClassName?: string;
}) {
  const titleId = useId();
  const { ref, check } = useScrollFade();
  const titled = props.title !== undefined;
  return (
    <section
      aria-labelledby={titled ? titleId : undefined}
      className={cls(styles.card, props.className)}
    >
      {titled ? (
        <h2 id={titleId} className={cls(styles.cardTitle)}>
          {props.title}
        </h2>
      ) : null}
      <div ref={ref} onScroll={check} className={cls(styles.scroll, props.scrollClassName)}>
        {props.children}
      </div>
    </section>
  );
}
