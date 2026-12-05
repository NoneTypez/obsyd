import { useNavigate } from "react-router";
import { useT } from "../../../core/i18n/I18nProvider";
import type { PluginPage, PluginProject } from "../../../core/plugins-service";
import { cls } from "../../../ui/cls";
import { Pill, type PillKind } from "../../../ui/Pill";
import styles from "./Page.module.css";
import { Cols, Empty, Panel } from "./Panel";

const PROJECT: Record<PluginProject["status"], { kind?: PillKind; key: string }> = {
  claim: { kind: "done", key: "dash.status.claim" },
  active: { kind: "run", key: "dash.status.active" },
  new: { key: "dash.status.new" },
  ended: { key: "pj.status.ended" },
};

function UsedRow(props: { used: PluginProject }) {
  const { t } = useT();
  const navigate = useNavigate();
  const { used } = props;
  const status = PROJECT[used.status];
  return (
    <tr>
      <td>
        <button
          type="button"
          className={cls(styles.rowlink)}
          onClick={() => navigate(`/projects/${used.projectId}`)}
        >
          <span className={cls(styles.ellipsis)}>{used.name}</span>
        </button>
      </td>
      <td>
        <span className={cls(styles.ellipsis, styles.muted)}>
          {used.tasks.length > 0 ? used.tasks.join(", ") : "—"}
        </span>
      </td>
      <td>
        <Pill kind={status.kind} icon={null}>
          {t(status.key)}
        </Pill>
      </td>
    </tr>
  );
}

/** «Where it is used»: each project with its tasks bound to the plugin (none: «—») and its status. */
export function UsedPanel(props: { page: PluginPage }) {
  const { t } = useT();
  const { used } = props.page;
  return (
    <Panel title={t("pl.used.title")}>
      {used.length === 0 ? (
        <Empty icon="projects" text={t("pl.used.empty")} />
      ) : (
        <table className={cls(styles.table)} aria-label={t("pl.used.title")}>
          <Cols widths={["42%", "36%", "22%"]} />
          <thead>
            <tr>
              <th>{t("pl.used.col.project")}</th>
              <th>{t("pl.used.col.task")}</th>
              <th>{t("pl.used.col.status")}</th>
            </tr>
          </thead>
          <tbody>
            {used.map((project) => (
              <UsedRow key={project.projectId} used={project} />
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}
