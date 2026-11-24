import { useT } from "../../../core/i18n/I18nProvider";
import { cls } from "../../../ui/cls";
import styles from "./Dialogs.module.css";

/** The one line of a refusal the dialog has no words of its own for (Q87). */
export function Failed() {
  const { t } = useT();
  return <p className={cls(styles.failed)}>{t("pr.error.text")}</p>;
}
