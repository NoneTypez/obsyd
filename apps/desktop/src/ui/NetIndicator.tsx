import type { HTMLAttributes, Ref } from "react";
import { useT } from "../core/i18n/I18nProvider";
import type { Connection } from "../core/services";
import { cls } from "./cls";
import styles from "./NetIndicator.module.css";

type Props = { state: Connection; ref?: Ref<HTMLElement> } & HTMLAttributes<HTMLElement> & {
    /** A button that opens the sources popover (SH-04); a plain span otherwise. */
    button?: boolean;
  };

/** «Connected / Partial / Not connected»: a coloured dot and the word of the catalog. */
export function NetIndicator({ state, button, className, ref, ...rest }: Props) {
  const { t } = useT();
  const content = (
    <>
      <span className={cls(styles.dot)} data-dot="" aria-hidden="true" />
      {t(`shell.net.${state}`)}
    </>
  );
  // `data-net`, not `data-state`: a Radix trigger sets its own `data-state` (open or closed).
  const shared = { ...rest, className: cls(styles.net, className), "data-net": state };
  if (button) {
    return (
      <button type="button" {...shared} ref={ref as Ref<HTMLButtonElement>}>
        {content}
      </button>
    );
  }
  return (
    <span {...shared} ref={ref as Ref<HTMLSpanElement>}>
      {content}
    </span>
  );
}
