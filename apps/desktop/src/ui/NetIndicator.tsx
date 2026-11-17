import type { HTMLAttributes } from "react";
import { useT } from "../core/i18n/I18nProvider";
import type { Connection } from "../core/services";
import { cls } from "./cls";
import styles from "./NetIndicator.module.css";

/** «Connected / Partial / Not connected»: a coloured dot and the word of the catalog. */
export function NetIndicator(props: { state: Connection } & HTMLAttributes<HTMLSpanElement>) {
  const { t } = useT();
  const { state, className, ...rest } = props;
  return (
    <span {...rest} className={cls(styles.net, className)} data-state={state}>
      <span className={cls(styles.dot)} data-dot="" aria-hidden="true" />
      {t(`shell.net.${state}`)}
    </span>
  );
}
