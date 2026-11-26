import { useT } from "../../core/i18n/I18nProvider";
import type { ProjectRow } from "../../core/projects-service";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import { EmptyState } from "../../ui/EmptyState";
import { ErrorState } from "../../ui/ErrorState";
import { Skeleton } from "../../ui/Skeleton";
import styles from "./Projects.module.css";
import { ProjectsTable } from "./ProjectsTable";
import type { ProjectActions } from "./project-menu";
import type { ProjectsLoad } from "./use-projects";

// The placeholder rows of the reference: eight rows, five lines in the columns of the table.
const SKELETON_ROWS = 8;
const SKELETON_LINES = ["34%", "14%", "20%", "12%", "10%"];

function Loading() {
  return (
    <div className={cls(styles.pad)}>
      {Array.from({ length: SKELETON_ROWS }, (_, row) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: identical placeholder rows
        <div key={row} className={cls(styles.skelrow)}>
          {SKELETON_LINES.map((width) => (
            <Skeleton key={width} width={width} />
          ))}
        </div>
      ))}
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
