import { Navigate, useNavigate, useParams } from "react-router";
import { useT } from "../../../core/i18n/I18nProvider";
import type { ProjectsService, TaskDirection, TaskRow } from "../../../core/projects-service";
import { useService } from "../../../core/services";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { PageActions, PageOwnTitle } from "../../../ui/PageHead";
import { useReadyHold } from "../../../ui/ReadySignal";
import { ChecklistTab } from "./ChecklistTab";
import { PageDialogs } from "./dialogs/PageDialogs";
import { usePageDialogs } from "./dialogs/page-dialogs";
import styles from "./Project.module.css";
import { ProjectSummary } from "./ProjectSummary";
import { ProjectTabs } from "./ProjectTabs";
import { tabOf } from "./project-route";
import type { TaskActions } from "./task-menu";
import { useProjectPage } from "./use-project-page";

/** «Edit» and «Delete»; «Export CSV» (O02) and «Start run» (RN) are drawn without action until their tasks (Q55). */
function HeadActions(props: { onEdit: () => void; onDelete: () => void }) {
  const { t } = useT();
  return (
    <PageActions>
      <Button icon="download">{t("ex2.btn")}</Button>
      <Button icon="edit" onClick={props.onEdit}>
        {t("pj.edit")}
      </Button>
      <Button
        kind="ghost"
        iconOnly
        icon="trash"
        aria-label={t("pj.menu.delete")}
        onClick={props.onDelete}
      />
      <Button kind="primary" icon="runs">
        {t("pj.run")}
      </Button>
    </PageActions>
  );
}

/** The card of one project (PJ-02, J02): its summary and four tabs, the checklist drawn. A project that does not
 * exist sends the person back to the list. */
export function ProjectPage() {
  const id = useParams().project ?? "";
  return <ProjectCard key={id} id={id} />;
}

function useTaskActions(
  service: ProjectsService | undefined,
  show: ReturnType<typeof usePageDialogs>["show"],
  reload: () => void,
): TaskActions {
  // A move asks no question: the core swaps the two tasks and the checklist is read again.
  const move = (task: TaskRow, direction: TaskDirection) => {
    service?.moveTask(task.id, direction).then(reload, reload);
  };
  return {
    onAdd: () => show({ kind: "task-new" }),
    onEdit: (task) => show({ kind: "task-edit", task }),
    onMove: move,
    onDelete: (task) => show({ kind: "task-delete", task }),
  };
}

function ProjectCard(props: { id: string }) {
  const tab = tabOf(useParams().tab);
  const service = useService("projects");
  const dev = useService("dev");
  const { summary, page, retry, reload } = useProjectPage(service, props.id);
  const tasks = page.kind === "ready" ? page.page.tasks : undefined;
  const dialogs = usePageDialogs(dev?.projectPage, tasks);
  const actions = useTaskActions(service, dialogs.show, reload);
  const navigate = useNavigate();
  // The reference loading state never answers; every other state holds the screenshot until its data is drawn.
  const waiting =
    summary.kind === "loading" || (page.kind === "loading" && dev?.state !== "loading");
  useReadyHold(service !== undefined && waiting);
  if (summary.kind === "gone") return <Navigate to="/projects" replace />;
  const canAdd = page.kind === "loading" || (tasks !== undefined && tasks.length > 0);
  return (
    <div className={cls(styles.page)}>
      <HeadActions
        onEdit={() => dialogs.show({ kind: "project-edit" })}
        onDelete={() => dialogs.show({ kind: "project-delete" })}
      />
      {summary.kind === "ready" ? <PageOwnTitle title={summary.row.name} /> : null}
      <section className={cls(styles.card)}>
        <ProjectSummary load={summary} />
        <ProjectTabs id={props.id} tab={tab} onAdd={canAdd ? actions.onAdd : undefined}>
          <ChecklistTab
            load={page}
            total={summary.kind === "ready" ? summary.row.profiles.total : 0}
            actions={actions}
            onRetry={retry}
            menuOpen={dialogs.menuOpen}
          />
        </ProjectTabs>
      </section>
      {summary.kind === "ready" ? (
        <PageDialogs
          open={dialogs.open}
          service={service}
          row={summary.row}
          page={page.kind === "ready" ? page.page : undefined}
          onClose={dialogs.close}
          onChanged={reload}
          onDeleted={() => navigate("/projects")}
        />
      ) : null}
    </div>
  );
}
