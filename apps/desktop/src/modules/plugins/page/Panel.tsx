import { type ReactNode, useId } from "react";
import { cls } from "../../../ui/cls";
import { Icon, type IconName } from "../../../ui/Icon";
import { Skeleton } from "../../../ui/Skeleton";
import { useScrollFade } from "../../../ui/useScrollFade";
import styles from "./Page.module.css";

/** One panel of the card (prototype `pl__panel`): a titled region whose body scrolls and fades its cut rows. */
export function Panel(props: {
  title: string;
  children: ReactNode;
  /** What stands at the end of the head («All runs»). */
  extra?: ReactNode;
  /** It takes the height of its content, not a share of the column. */
  fit?: boolean;
}) {
  const titleId = useId();
  const { ref, check } = useScrollFade(props.children);
  return (
    <section aria-labelledby={titleId} className={cls(styles.card, props.fit && styles.fit)}>
      <header className={cls(styles.phead)}>
        <h2 id={titleId} className={cls(styles.title)}>
          {props.title}
        </h2>
        {props.extra}
      </header>
      <div ref={ref} onScroll={check} className={cls(styles.pbody)}>
        {props.children}
      </div>
    </section>
  );
}

// prototype plugins.js `skel`: three rows of five bars.
const BARS = ["34%", "14%", "20%", "12%", "10%"];

/** The placeholder rows of a panel or the summary while the plugin loads. */
export function SkeletonRows() {
  return (
    <div className={cls(styles.sk)}>
      {Array.from({ length: 3 }, (_, row) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: placeholders have no identity
        <div key={row} className={cls(styles.skelrow)}>
          {BARS.map((width) => (
            <Skeleton key={width} width={width} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** The muted line of an empty panel under its icon (prototype `.empty--inline`). */
export function Empty(props: { icon: IconName; text: string }) {
  return (
    <div className={cls(styles.empty)}>
      <Icon name={props.icon} />
      <p>{props.text}</p>
    </div>
  );
}

/** The fixed widths of a panel table (prototype plugins.js `cols`). */
export function Cols(props: { widths: string[] }) {
  return (
    <colgroup>
      {props.widths.map((width) => (
        <col key={width} style={{ width }} />
      ))}
    </colgroup>
  );
}
