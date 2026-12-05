import { Navigate, useNavigate, useParams } from "react-router";
import { useT } from "../../../core/i18n/I18nProvider";
import type { ProjectsService, TaskDirection, TaskRow } from "../../../core/projects-service";
import { useService } from "../../../core/services";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { ExportButton, useExportStill } from "../../../ui/export/ExportButton";
import { PageActions, PageOwnTitle } from "../../../ui/PageHead";
import { useReadyHold } from "../../../ui/ReadySignal";
import { PageDialogs } from "./dialogs/PageDialogs";
import { usePageDialogs } from "./dialogs/page-dialogs";
import styles from "./Project.module.css";
import { ProjectSummary } from "./ProjectSummary";
import { ProjectTabs } from "./ProjectTabs";
import { exportSetOf, type ProjectTab, tabOf } from "./project-route";
import { TabBody, TabTools } from "./TabBody";
import type { TaskActions } from "./task-menu";
import { useCardTabs } from "./use-card-tabs";
import { useProjectPage } from "./use-project-page";

/** «Export CSV» of the open tab's set (O02), «Edit» and «Delete»; «Start run» (RN) is drawn without action until
 * its task (Q55). */
function HeadActions(props: { tab: ProjectTab; onEdit: () => void; onDelete: () => void }) {
  const { t } = useT();
  const set = exportSetOf(props.tab);
  return (
    <PageActions>
      <ExportButton start={{ sets: [set], focus: set }} still={useExportStill("project")} />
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

/** The card of one project (PJ-02, J02, J03): its summary and four tabs. A project that does not exist sends the
 * person back to the list. */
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
    onMark: (task) => show({ kind: "mark", task: task.id }),
  };
}

/** The reference loading state never answers; every other state holds the screenshot until its data is drawn. */
function isWaiting(
  tab: ProjectTab,
  card: ReturnType<typeof useProjectPage>,
  tabLoading: boolean,
  state: string | undefined,
): boolean {
  if (card.summary.kind === "loading") return true;
  if (state === "loading") return false;
  const pageTab = tab === "checklist" || tab === "notes";
  return (pageTab && card.page.kind === "loading") || tabLoading;
}

function ProjectCard(props: { id: string }) {
  const tab = tabOf(useParams().tab);
  const service = useService("projects");
  const dev = useService("dev");
  const card = useProjectPage(service, props.id);
  const { summary, page } = card;
  const owner = dev?.screen === "project" && dev.extra.owner === "incomplete";
  const tabs = useCardTabs(service, props.id, tab, owner ? "incomplete" : "all");
  const tasks = page.kind === "ready" ? page.page.tasks : undefined;
  const dialogs = usePageDialogs(dev?.projectPage, tasks);
  const reload = () => {
    card.reload();
    tabs.reload();
  };
  const actions = useTaskActions(service, dialogs.show, reload);
  const navigate = useNavigate();
  useReadyHold(service !== undefined && isWaiting(tab, card, tabs.loading, dev?.state));
  if (summary.kind === "gone") return <Navigate to="/projects" replace />;
  const parts = {
    tab,
    page,
    tabs,
    total: summary.kind === "ready" ? summary.row.profiles.total : 0,
    actions,
    onRetryPage: card.retry,
    saveNotes: async (notes: string) => {
      await service?.saveNotes(props.id, notes);
      card.keepNotes(notes);
    },
    menuOpen: dialogs.menuOpen,
  };
  return (
    <div className={cls(styles.page)}>
      <HeadActions
        tab={tab}
        onEdit={() => dialogs.show({ kind: "project-edit" })}
        onDelete={() => dialogs.show({ kind: "project-delete" })}
      />
      {summary.kind === "ready" ? <PageOwnTitle title={summary.row.name} /> : null}
      <section className={cls(styles.card)}>
        <ProjectSummary load={summary} />
        <ProjectTabs
          id={props.id}
          tab={tab}
          tools={<TabTools {...parts} onMark={() => dialogs.show({ kind: "mark" })} />}
        >
          <TabBody {...parts} />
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
