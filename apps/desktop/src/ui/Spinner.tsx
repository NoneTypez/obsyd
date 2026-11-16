import { cls } from "./cls";
import styles from "./Spinner.module.css";

/** A small spinning ring in the colour of the text (it stops under reduced motion, see base.css). */
export function Spinner() {
  return <span className={cls(styles.spinner)} aria-hidden="true" />;
}
