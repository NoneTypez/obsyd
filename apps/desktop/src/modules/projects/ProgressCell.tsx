import { formatNumber } from "../../core/format";
import { useT } from "../../core/i18n/I18nProvider";
import { cls } from "../../ui/cls";
import { Meter } from "../../ui/Meter";
import styles from "./Projects.module.css";

/** «45 of 52» over a meter of the whole percent, as the reference rounds it; the list draws a wide meter. */
export function ProgressCell(props: { done: number; total: number; wide?: boolean }) {
  const { t, lang } = useT();
  const { done, total } = props;
  const text = t("pj.progress", {
    done: formatNumber(lang, done),
    total: formatNumber(lang, total),
  });
  return (
    <span className={cls(styles.tasks, props.wide && styles.wide)}>
      <span className={cls(styles.muted)}>{text}</span>
      <Meter value={total ? Math.round((done / total) * 100) : 0} label={text} stop={false} />
    </span>
  );
}
