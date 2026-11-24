import type { ReactNode } from "react";
import styles from "./Banner.module.css";
import { cls } from "./cls";
import { Icon, type IconName } from "./Icon";

/**
 * A warning over the content: an icon, the text and an optional action (for example «Retry»). With a `title` the
 * text is two paragraphs, the title in bold (the import report's «Delete the source file?»). A refusal (`tone="bad"`)
 * is red and an alert; a success (`tone="ok"`) is green with a check.
 */
export function Banner(props: {
  children: ReactNode;
  title?: string;
  action?: ReactNode;
  /** `bad`: a refusal in the negative colours, read out at once (prototype `.banner--bad`). */
  /** `ok`: a success in the positive colours with a check (prototype `.banner--ok`). */
  tone?: "caution" | "bad" | "ok";
  /** Another icon than the tone's (the cancelled batch's «stop», B01). */
  icon?: IconName;
}) {
  const bad = props.tone === "bad";
  const ok = props.tone === "ok";
  return (
    <div
      role={bad ? "alert" : "status"}
      data-tone={bad || ok ? props.tone : undefined}
      className={cls(styles.banner)}
    >
      <Icon name={props.icon ?? (ok ? "check" : "alert")} className={styles.icon} />
      {props.title === undefined ? (
        <p className={cls(styles.text)}>{props.children}</p>
      ) : (
        <div className={cls(styles.text)}>
          <p>
            <b>{props.title}</b>
          </p>
          <p>{props.children}</p>
        </div>
      )}
      {props.action}
    </div>
  );
}
