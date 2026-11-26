import { useT } from "../../core/i18n/I18nProvider";
import type { ProjectRow } from "../../core/projects-service";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import { EmptyState } from "../../ui/EmptyState";
import { ErrorState } from "../../ui/ErrorState";
import styles from "./Projects.module.css";
import { ProjectsTable } from "./ProjectsTable";
import type { ProjectActions } from "./project-menu";
import { SkeletonRows } from "./SkeletonRows";
import type { ProjectsLoad } from "./use-projects";

function Loading() {
  return (
    <div className={cls(styles.pad)}>
      <SkeletonRows />
    </div>
  );
}

/** What the card shows: placeholders, the failure, no projects, no project of the status, or the table. */
export function ProjectsBody(props: {
  load: ProjectsLoad;
  rows: ProjectRow[];
  onRetry: () => void;
  onNew: () => void;
  actions: ProjectActions;
  sort?: { id: string; desc: boolean } | undefined;
  menuOpen?: string | undefined;
}) {
  const { t } = useT();
  const { load } = props;
  if (load.kind === "loading") return <Loading />;
  if (load.kind === "error") {
    return (
      <div className={cls(styles.pad)}>
        <ErrorState
          center
          title={t("pj.error.title")}
          text={t("pj.error.text")}
          onRetry={props.onRetry}
        />
      </div>
    );
  }
  if (load.rows.length === 0) {
    const action = (
      <Button kind="primary" icon="plus" onClick={props.onNew}>
        {t("pj.new")}
      </Button>
    );
    return (
      <div className={cls(styles.pad)}>
        <EmptyState
          center
          icon="projects"
          title={t("pj.empty.title")}
          text={t("pj.empty.text")}
          action={action}
        />
      </div>
    );
  }
  if (props.rows.length === 0) {
    return (
      <div className={cls(styles.pad)}>
        <EmptyState center icon="projects" text={t("pj.empty.filter")} />
      </div>
    );
  }
  return (
    <ProjectsTable
      rows={props.rows}
      actions={props.actions}
      sort={props.sort}
      menuOpen={props.menuOpen}
    />
  );
}
