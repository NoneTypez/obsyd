import { useNavigate } from "react-router";
import { formatDuration, formatNumber } from "../../core/format";
import { useT } from "../../core/i18n/I18nProvider";
import type { RunRow } from "../../core/runs-service";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import { EmptyState } from "../../ui/EmptyState";
import { Meter } from "../../ui/Meter";
import { useNow } from "../../ui/useNow";
import { RunPill } from "./RunPill";
import styles from "./Runs.module.css";
import { minutesLeft, runName, spentPercent, usdShort } from "./runs-view";
import { SkeletonRows } from "./SkeletonRows";

/** One run that goes on: actions, time left, the spend against its limit, «Open» and «Pause» or «Resume». */
function RunCard(props: { row: RunRow; now: number; onControl: (row: RunRow) => void }) {
  const { t, plural, lang } = useT();
  const { row } = props;
  const name = runName(row, t("lg.none"));
  const left = minutesLeft(row, props.now);
  const paused = row.status === "paused";
  const navigate = useNavigate();
  const open = () => navigate(`/runs/${row.id}`);
  return (
    <article aria-label={name} className={cls(styles.run)}>
      <div className={cls(styles.row)}>
        <button type="button" className={cls(styles.rowlink)} onClick={open}>
          <span className={cls(styles.ellipsis)}>{name}</span>
        </button>
        <RunPill status={row.status} />
      </div>
      <div className={cls(styles.row, styles.meta)}>
        <span>
          {plural("run.actions", row.actions.total ?? row.actions.done, {
            done: formatNumber(lang, row.actions.done),
          })}
        </span>
        <span>{left === null ? null : t("run.timeLeft", { time: formatDuration(t, left) })}</span>
      </div>
      <Meter value={spentPercent(row)} label={t("common.progress")} />
      <div className={cls(styles.row, styles.meta)}>
        <span>
          {t("run.limit", {
            spent: usdShort(lang, row.spent),
            limit: row.limit ? usdShort(lang, row.limit) : t("lg.none"),
          })}
        </span>
      </div>
      <div className={cls(styles.buttons)}>
        <Button size="sm" onClick={open}>
          {t("rn.card.open")}
        </Button>
        <Button
          kind="ghost"
          size="sm"
          icon={paused ? "arrow-right" : "pause"}
          onClick={() => props.onControl(row)}
        >
          {paused ? t("rn.btn.resume") : t("rn.card.pause")}
        </Button>
      </div>
    </article>
  );
}

/** «Running now»: a card per run that goes on, «Nothing is running», or placeholders while the list loads. */
export function ActiveRuns(props: {
  rows: RunRow[] | undefined;
  onControl: (row: RunRow) => void;
}) {
  const { t } = useT();
  const now = useNow();
  const { rows } = props;
  let body = <SkeletonRows rows={2} />;
  if (rows && rows.length === 0) {
    body = (
      <div className={cls(styles.inline)}>
        <EmptyState
          center
          icon="runs"
          title={t("rn.active.none")}
          text={t("rn.active.none.text")}
        />
      </div>
    );
  } else if (rows) {
    body = (
      <div className={cls(styles.cards)}>
        {rows.map((row) => (
          <RunCard key={row.id} row={row} now={now} onControl={props.onControl} />
        ))}
      </div>
    );
  }
  return (
    <section aria-label={t("rn.active.title")} className={cls(styles.card, styles.active)}>
      <h2 className={cls(styles.title)}>{t("rn.active.title")}</h2>
      {body}
    </section>
  );
}
