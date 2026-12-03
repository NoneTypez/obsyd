import type { ReactNode } from "react";
import { cls } from "../../ui/cls";
import { useScrollFade } from "../../ui/useScrollFade";
import styles from "./Settings.module.css";

/** The card of a settings section (prototype `.st__main`): its title, the tools of its head and its body. */
export function SettingsCard(props: { title: string; tools?: ReactNode; children: ReactNode }) {
  // The body scrolls and fades its last rows while there is more below (prototype `.card__scroll.is-more`).
  const { ref, check } = useScrollFade(props.children);
  return (
    <section className={cls(styles.card)} aria-labelledby="settings-title">
      <div className={cls(styles.head)}>
        <h2 id="settings-title" className={cls(styles.title)}>
          {props.title}
        </h2>
        {props.tools ? <div className={cls(styles.tools)}>{props.tools}</div> : null}
      </div>
      <div ref={ref} onScroll={check} className={cls(styles.body)}>
        {props.children}
      </div>
    </section>
  );
}
