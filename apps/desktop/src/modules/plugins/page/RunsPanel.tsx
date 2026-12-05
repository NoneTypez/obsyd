import { useNavigate } from "react-router";
import { formatDate, formatNumber, formatTime } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import type { PluginPage, PluginRun } from "../../../core/plugins-service";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import type { IconName } from "../../../ui/Icon";
import { Pill, type PillKind } from "../../../ui/Pill";
import styles from "./Page.module.css";
import { Cols, Empty, Panel } from "./Panel";

// prototype plugins.js `RUN`; an interrupted run has no word of its own and reads as failed (Q98).
const RUN: Record<PluginRun["status"], [PillKind | undefined, IconName, string]> = {
  running: ["run", "refresh", "running"],
  paused: [undefined, "pause", "paused"],
  stopped: ["stopped", "stop", "stopped"],
  limit: ["stopped", "alert", "limit"],
  done: ["done", "check", "done"],
  doneErrors: ["stopped", "alert", "doneErr"],
  failed: ["failed", "alert", "failed"],
  interrupted: ["failed", "alert", "failed"],
};

function RunRow(props: { run: PluginRun }) {
  const { t, lang } = useT();
  const { run } = props;
  const [kind, icon, word] = RUN[run.status];
  const total = run.actions.total ?? run.actions.done;
  const navigate = useNavigate();
  return (
    <tr>
      <td>
        <button
          type="button"
          className={cls(styles.rowlink, styles.name)}
          onClick={() => navigate(`/runs/${run.runId}`)}
        >
          <span className={cls(styles.ellipsis)}>{run.project ?? "—"}</span>
          <span className={cls(styles.desc)}>
            <span>{formatDate(lang, run.startedAt)}</span>{" "}
            <span>{formatTime(lang, run.startedAt)}</span>
          </span>
        </button>
      </td>
      <td>
        <Pill kind={kind} icon={icon}>
          {t(`rn.status.${word}`)}
        </Pill>
      </td>
      <td className={cls(styles.muted)}>
        <span className={cls(styles.ellipsis)}>
          {t("pl.runs.of", {
            done: formatNumber(lang, run.actions.done),
            total: formatNumber(lang, total),
          })}
        </span>
      </td>
    </tr>
  );
}

/** «Recent runs»: the five newest runs of the plugin; «All runs» leads to the runs section. */
export function RunsPanel(props: { page: PluginPage }) {
  const { t } = useT();
  const navigate = useNavigate();
  const all = (
    <Button kind="ghost" size="sm" onClick={() => navigate("/runs")}>
      {t("pl.runs.all")}
    </Button>
  );
  const { runs } = props.page;
  return (
    <Panel title={t("pl.runs.title")} extra={all}>
      {runs.length === 0 ? (
        <Empty icon="runs" text={t("pl.runs.empty")} />
      ) : (
        <table className={cls(styles.table)} aria-label={t("pl.runs.title")}>
          <Cols widths={["40%", "36%", "24%"]} />
          <thead>
            <tr>
              <th>{t("pl.runs.col.run")}</th>
              <th>{t("pl.runs.col.status")}</th>
              <th>{t("pl.runs.col.actions")}</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((run) => (
              <RunRow key={run.runId} run={run} />
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}
