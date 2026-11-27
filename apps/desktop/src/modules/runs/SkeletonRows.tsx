import { cls } from "../../ui/cls";
import { Skeleton } from "../../ui/Skeleton";
import styles from "./Runs.module.css";

// The placeholder rows of the reference (prototype runs.js `skel(n)`): five lines in the grid of profiles.css.
const LINES = ["34%", "14%", "20%", "12%", "10%"];

/** `rows` placeholder rows: two in «Running now», seven in the history. */
export function SkeletonRows(props: { rows: number }) {
  return (
    <div className={cls(styles.skel)}>
      {Array.from({ length: props.rows }, (_, row) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: identical placeholder rows
        <div key={row} className={cls(styles.skelrow)}>
          {LINES.map((width) => (
            <Skeleton key={width} width={width} />
          ))}
        </div>
      ))}
    </div>
  );
}
