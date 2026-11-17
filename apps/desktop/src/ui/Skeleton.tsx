import type { CSSProperties } from "react";
import { cls } from "./cls";
import styles from "./States.module.css";

/** A placeholder line while data loads; `block` fills the space of a chart. Hidden from screen readers. */
export function Skeleton(props: { width?: string; block?: boolean }) {
  const style = props.width === undefined ? undefined : ({ "--sk": props.width } as CSSProperties);
  return (
    <span
      aria-hidden="true"
      data-skeleton=""
      className={cls(styles.skeleton, props.block && styles.block)}
      style={style}
    />
  );
}

/** Several skeleton lines, one per width. */
export function Skeletons(props: { widths: readonly string[] }) {
  return (
    <div className={cls(styles.skeletons)}>
      {props.widths.map((width, index) => (
        // The lines are identical placeholders; their place in the list is their identity.
        // biome-ignore lint/suspicious/noArrayIndexKey: static placeholders
        <Skeleton key={index} width={width} />
      ))}
    </div>
  );
}
