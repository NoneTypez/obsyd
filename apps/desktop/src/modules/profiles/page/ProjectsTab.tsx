import { formatNumber } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import type { ProfilePage } from "../../../core/profiles-service";
import { cls } from "../../../ui/cls";
import { EmptyState } from "../../../ui/EmptyState";
import { Meter } from "../../../ui/Meter";
import { Pill, type PillKind } from "../../../ui/Pill";
import styles from "./Profile.module.css";

type Project = ProfilePage["projects"][number];

// The pill of a project status, as the reference draws it: an open claim is done, an active project runs.
const STATUS_KIND: Record<string, PillKind> = { claim: "done", active: "run" };
const KNOWN = ["new", "active", "claim"];

function Tasks(props: { project: Project }) {
  const { t, plural, lang } = useT();
  const { done, total } = props.project.tasks;
  if (!total) return <span className={cls(styles.muted)}>{t("pr.tasks.none")}</span>;
  const text = plural("pr.tasks", total, { done: formatNumber(lang, done) });
  return (
    <span className={cls(styles.tasks)}>
      <span className={cls(styles.muted)}>{text}</span>
      <Meter value={Math.round((done / total) * 100)} label={text} stop={false} />
    </span>
  );
}

function StatusPill(props: { status: string }) {
  const { t } = useT();
  const kind = STATUS_KIND[props.status];
  const text = KNOWN.includes(props.status) ? t(`dash.status.${props.status}`) : props.status;
  return kind ? (
    <Pill kind={kind} icon={null}>
      {text}
    </Pill>
  ) : (
    <Pill icon={null}>{text}</Pill>
  );
}

/** «Projects»: every project with this profile's tasks (no table of participation yet, as the list of P01). */
export function ProjectsTab(props: { page: ProfilePage }) {
  const { t } = useT();
  if (props.page.projects.length === 0) {
    return <EmptyState center icon="projects" text={t("pr.proj.empty")} />;
  }
  return (
    <table className={cls(styles.table)} aria-label={t("pr.tab.projects")}>
      <thead>
        <tr>
          <th>{t("pr.proj.col.project")}</th>
          <th>{t("pr.proj.col.tasks")}</th>
          <th>{t("pr.proj.col.status")}</th>
        </tr>
      </thead>
      <tbody>
        {props.page.projects.map((project) => (
          <tr key={project.id}>
            <td>{project.name}</td>
            <td>
              <Tasks project={project} />
            </td>
            <td>
              <StatusPill status={project.status} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
