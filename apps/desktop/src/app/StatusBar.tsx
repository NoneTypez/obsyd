import { useT } from "../core/i18n/I18nProvider";
import { useService } from "../core/services";
import { cls } from "../ui/cls";
import styles from "./StatusBar.module.css";

/** The bottom bar: the connection indicator, a colour and a word (the colour is never alone). */
export function StatusBar() {
  const { t } = useT();
  const connection = useService("shell")?.connection ?? "off";
  return (
    <footer className={cls(styles.bar)}>
      <span role="status" className={cls(styles.net)} data-state={connection}>
        <span className={cls(styles.dot)} aria-hidden="true" />
        {t(`shell.net.${connection}`)}
      </span>
    </footer>
  );
}
