import { formatDuration, formatNumber, formatUsd } from "../../core/format";
import { useT } from "../../core/i18n/I18nProvider";
import type { ActiveRun } from "../../core/services";
import { cls } from "../../ui/cls";
import { Meter } from "../../ui/Meter";
import styles from "./Runs.module.css";

/** How much of its money limit a run has spent, in whole percent rounded half up (raw cents, integer math). */
function spentPercent(run: ActiveRun): number {
  if (run.limitCents <= 0n) return 0;
  return Number((run.spentCents * 200n + run.limitCents) / (run.limitCents * 2n));
}

/** The runs that keep going while the vault is locked: name, actions, spent against the limit, time left. */
export function AutoLockRuns(props: { runs: ActiveRun[] }) {
  const { t, plural, lang } = useT();
  return (
    <div className={cls(styles.runs)}>
      {props.runs.map((run) => (
        <div key={run.id} className={cls(styles.run)}>
          <div className={cls(styles.row)}>
            <span>
              {run.project} · {run.plugin}
            </span>
            <span className={cls(styles.meta)}>
              {plural("run.actions", run.total, { done: formatNumber(lang, run.done) })}
            </span>
          </div>
          <Meter value={spentPercent(run)} label={t("common.progress")} />
          <div className={cls(styles.row, styles.meta)}>
            <span>
              {t("run.limit", {
                spent: formatUsd(lang, run.spentCents),
                limit: formatUsd(lang, run.limitCents),
              })}
            </span>
            <span>{t("run.timeLeft", { time: formatDuration(t, run.minutesLeft) })}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
