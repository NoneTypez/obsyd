import type { TodoRow } from "../../../core/dashboard-service";
import { formatDuration, formatNumber } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import { minutesLeft, runName, spentPercent, usdShort } from "../../../core/run-words";
import type { RunRow } from "../../../core/runs-service";
import { cls } from "../../../ui/cls";
import { EmptyState } from "../../../ui/EmptyState";
import { Meter } from "../../../ui/Meter";
import { useNow } from "../../../ui/useNow";
import styles from "../tiles.module.css";
import { TodoList } from "./TodoList";
import type { CurrentWork as Work } from "./work-view";

/** A run that goes on (prototype `u.run`): actions, the spend against its limit with the limit's stop, time left. */
function RunCard(props: { row: RunRow; now: number }) {
  const { t, plural, lang } = useT();
  const { row } = props;
  const left = minutesLeft(row, props.now);
  return (
    <div className={cls(styles.run)}>
      <div className={cls(styles.runRow)}>
        <span>{runName(row, t("lg.none"))}</span>
        <span className={cls(styles.runMeta)}>
          {plural("run.actions", row.actions.total ?? row.actions.done, {
            done: formatNumber(lang, row.actions.done),
          })}
        </span>
      </div>
      <Meter value={spentPercent(row)} label={t("common.progress")} />
      <div className={cls(styles.runRow, styles.runMeta)}>
        <span>
          {t("run.limit", {
            spent: usdShort(lang, row.spent),
            limit: row.limit ? usdShort(lang, row.limit) : t("lg.none"),
          })}
        </span>
        <span>{left === null ? null : t("run.timeLeft", { time: formatDuration(t, left) })}</span>
      </div>
    </div>
  );
}

/** «Current work» (DB-06): the runs that go on, or the To Do list of unfinished project tasks when none does. */
export function CurrentWork(props: { work: Work }) {
  const { t } = useT();
  const now = useNow();
  if (props.work.kind === "runs") {
    return props.work.runs.map((row) => <RunCard key={row.id} row={row} now={now} />);
  }
  if (props.work.todo.length === 0) return <EmptyState icon="check" text={t("dash.todo.empty")} />;
  return <TodoList todo={props.work.todo satisfies TodoRow[]} />;
}
