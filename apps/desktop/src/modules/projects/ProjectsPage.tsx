import { useT } from "../../core/i18n/I18nProvider";
import { PROJECT_STATUSES } from "../../core/projects-service";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import { ExportButton, useExportStill } from "../../ui/export/ExportButton";
import { PageActions } from "../../ui/PageHead";
import { useReadyHold } from "../../ui/ReadySignal";
import { SearchField } from "../../ui/SearchField";
import { Segmented } from "../../ui/Segmented";
import { ProjectDialogs } from "./dialogs/ProjectDialogs";
import styles from "./Projects.module.css";
import { ProjectsBody } from "./ProjectsBody";
import { type StatusFilter, statusKey } from "./projects-view";
import { useProjectsScreen } from "./use-projects-screen";

/** Search and the status filter (All, Active, Claim open, New, Finished). */
function Toolbar(props: {
  query: string;
  onQuery: (query: string) => void;
  status: StatusFilter;
  onStatus: (status: StatusFilter) => void;
}) {
  const { t } = useT();
  const options = [
    { value: "all" as const, label: t("pj.filter.all") },
    ...PROJECT_STATUSES.map((status) => ({ value: status, label: t(statusKey(status)) })),
  ];
  return (
    <div className={cls(styles.toolbar)}>
      <SearchField label={t("pj.search")} value={props.query} onChange={props.onQuery} />
      <Segmented
        label={t("pj.filter.label")}
        value={props.status}
        options={options}
        onChange={props.onStatus}
      />
    </div>
  );
}

/**
 * The projects screen (PJ-01, J01): every project with its networks, status, profiles finished, tasks and the time
 * of its last change; search, status filter and sorting; «New project», and «Edit» and «Delete» from the row menu.
 * «Export CSV» (O02), «Open» (J02) and «Start a run» (RN) have no action until their tasks (Q55).
 */
export function ProjectsPage() {
  const { t } = useT();
  const screen = useProjectsScreen();
  const { load, dialogs } = screen;
  // The tools wait for the list; the reference loading state never gets one, so it is shown as it is.
  useReadyHold(
    load.kind === "loading" && screen.service !== undefined && screen.dev?.state !== "loading",
  );
  const bare = load.kind === "error" || (load.kind === "ready" && load.rows.length === 0);
  return (
    <>
      <PageActions>
        <ExportButton
          start={{ sets: ["projects"], focus: "projects" }}
          still={useExportStill("projects")}
        />
        <Button kind="primary" icon="plus" onClick={screen.newProject}>
          {t("pj.new")}
        </Button>
      </PageActions>
      <section className={cls(styles.card)}>
        {bare ? null : (
          <Toolbar
            query={screen.query}
            onQuery={screen.setQuery}
            status={screen.status}
            onStatus={screen.setStatus}
          />
        )}
        <ProjectsBody
          load={load}
          rows={screen.rows}
          onRetry={screen.retry}
          onNew={screen.newProject}
          actions={screen.actions}
          sort={screen.preset?.sort}
          menuOpen={screen.menuOpen}
        />
      </section>
      <ProjectDialogs
        open={dialogs.open}
        service={screen.service}
        onClose={dialogs.close}
        onDone={screen.reload}
      />
    </>
  );
}
