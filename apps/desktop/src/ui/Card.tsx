import { type ReactNode, useCallback, useEffect, useId, useRef } from "react";
import { cls } from "./cls";
import styles from "./Layout.module.css";

/** Marks the body while there is more to scroll below, so its last rows fade (prototype `fadeScroller`). */
function useMoreBelow() {
  const ref = useRef<HTMLDivElement>(null);
  const check = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const more =
      el.scrollHeight > el.clientHeight + 1 && el.scrollTop + el.clientHeight < el.scrollHeight - 1;
    el.toggleAttribute("data-more", more);
  }, []);
  useEffect(() => {
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, [check]);
  return { ref, check };
}

/** A card: a titled region with a body that scrolls inside and fades its cut rows. */
export function Card(props: { title: string; children: ReactNode; className?: string }) {
  const titleId = useId();
  const { ref, check } = useMoreBelow();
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
