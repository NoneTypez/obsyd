import type { CSSProperties } from "react";
import { cls } from "./cls";
import styles from "./Meter.module.css";

/** A named progress bar; `value` is a percentage. The amber stop marks the limit before anything runs. */
export function Meter(props: { value: number; label: string; stop?: boolean }) {
  const fill = { "--fill": `${props.value}%` } as CSSProperties;
  return (
    <div
      role="progressbar"
      aria-label={props.label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.min(Math.round(props.value), 100)}
      className={cls(styles.meter)}
      style={fill}
    >
      <div className={cls(styles.fill)} />
      {props.stop === false ? null : <span className={cls(styles.stop)} data-stop="" />}
    </div>
  );
}
