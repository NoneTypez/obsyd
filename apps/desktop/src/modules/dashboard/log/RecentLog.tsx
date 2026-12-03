import { formatTime } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import type { LogEventsPage } from "../../../core/log-service";
import { cls } from "../../../ui/cls";
import { Icon } from "../../../ui/Icon";
import styles from "../tiles.module.css";
import { lineSource, recentLines, tileText } from "./log-view";

/** «Recent log» (DB-06): the journal's newest lines with their level, source and time. */
export function RecentLog(props: { page: LogEventsPage }) {
  const { t, lang } = useT();
  return recentLines(props.page).map((line) => (
    <div key={line.seq} className={cls(styles.evt)} data-level={line.level}>
      <Icon
        name={line.level === "info" ? "info" : "alert"}
        size="sm"
        className={cls(styles.evtIcon)}
      />
      <div className={cls(styles.evtMain)}>
        <p className={cls(styles.evtMsg)}>{tileText(line, t, lang)}</p>
        <p className={cls(styles.evtMeta)}>
          {`${t(`dash.log.level.${line.level}`)} · ${t(`dash.log.src.${lineSource(line)}`)} · ${formatTime(lang, line.at)}`}
        </p>
      </div>
    </div>
  ));
}
