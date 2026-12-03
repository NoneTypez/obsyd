import { formatNumber } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import type { ProjectRow } from "../../../core/projects-service";
import { cls } from "../../../ui/cls";
import { Meter } from "../../../ui/Meter";
import { Pill } from "../../../ui/Pill";
import styles from "../tiles.module.css";
import { donePercent, shownProjects, statusPill } from "./projects-view";

/** «Project progress» (DB-06): each project that goes on, its status and the profiles that finished it. */
export function ProjectProgress(props: { projects: ProjectRow[] }) {
  const { t, plural, lang } = useT();
  return shownProjects(props.projects).map((project) => {
    const pill = statusPill(project.status === "ended" ? "new" : project.status);
    return (
      <div key={project.id} className={cls(styles.proj)}>
        <div className={cls(styles.projRow)}>
          <span className={cls(styles.ellipsis, styles.projName)}>{project.name}</span>
          <Pill kind={pill.kind} icon={null}>
            {t(pill.key)}
          </Pill>
        </div>
        <Meter value={donePercent(project.profiles)} label={t("common.progress")} stop={false} />
        <p className={cls(styles.projMeta)}>
          {plural("dash.profiles.of", project.profiles.total, {
            done: formatNumber(lang, project.profiles.done),
          })}
        </p>
      </div>
    );
  });
}
