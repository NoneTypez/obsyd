import { cls } from "../../ui/cls";
import { Skeleton } from "../../ui/Skeleton";
import styles from "./Projects.module.css";

// The placeholder rows of the reference (prototype projects.js `skel(8)`): eight rows, five lines.
const SKELETON_ROWS = 8;
const SKELETON_LINES = ["34%", "14%", "20%", "12%", "10%"];

/** The rows a projects table shows while it loads (the list and the checklist). */
export function SkeletonRows() {
  return (
    <>
      {Array.from({ length: SKELETON_ROWS }, (_, row) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: identical placeholder rows
        <div key={row} className={cls(styles.skelrow)}>
          {SKELETON_LINES.map((width) => (
            <Skeleton key={width} width={width} />
          ))}
        </div>
      ))}
    </>
  );
}
