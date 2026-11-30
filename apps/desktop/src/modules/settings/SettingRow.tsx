import type { ReactNode } from "react";
import { cls } from "../../ui/cls";
import styles from "./Settings.module.css";

/** One setting (prototype `.st__row`): its name and hint on the left, its control on the right. */
export function SettingRow(props: { label: string; hint: string; children: ReactNode }) {
  return (
    <div className={cls(styles.row)}>
      <div className={cls(styles.text)}>
        <p className={cls(styles.label)}>{props.label}</p>
        <p className={cls(styles.hint)}>{props.hint}</p>
      </div>
      <div className={cls(styles.control)}>{props.children}</div>
    </div>
  );
}
