import type { ReactNode } from "react";
import { useT } from "../../../core/i18n/I18nProvider";
import { Button } from "../../../ui/Button";
import { ChecklistTab } from "./ChecklistTab";
import { NotesTab } from "./notes/NotesTab";
import { ProgressTab } from "./progress/ProgressTab";
import { ProgressTools } from "./progress/ProgressTools";
import { isEmptyMatrix } from "./progress/progress-view";
import type { ProjectTab } from "./project-route";
import type { TaskActions } from "./task-menu";
import type { useCardTabs } from "./use-card-tabs";
import type { PageLoad } from "./use-project-page";
import { VolumeTab } from "./volume/VolumeTab";

export interface TabParts {
  tab: ProjectTab;
  page: PageLoad;
  tabs: ReturnType<typeof useCardTabs>;
  total: number;
  actions: TaskActions;
  onRetryPage: () => void;
  saveNotes: (notes: string) => Promise<unknown>;
  menuOpen?: string | undefined;
}

/** The content of the open tab of a project card. */
export function TabBody(props: TabParts) {
  const { tabs } = props;
  if (props.tab === "progress")
    return (
      <ProgressTab load={tabs.progress.load} filter={tabs.filter} onRetry={tabs.progress.retry} />
    );
  if (props.tab === "volume")
    return <VolumeTab load={tabs.volume.load} onRetry={tabs.volume.retry} />;
  if (props.tab === "notes")
    return <NotesTab load={props.page} save={props.saveNotes} onRetry={props.onRetryPage} />;
  return (
    <ChecklistTab
      load={props.page}
      total={props.total}
      actions={props.actions}
      onRetry={props.onRetryPage}
      menuOpen={props.menuOpen}
    />
  );
}

/** The end of the tab row: «Add task» on a checklist with tasks, the progress tools on a matrix, else nothing. */
export function TabTools(props: TabParts & { onMark: () => void }): ReactNode {
  const { t } = useT();
  const { page, tabs } = props;
  if (props.tab === "checklist") {
    const canAdd = page.kind === "loading" || (page.kind === "ready" && page.page.tasks.length > 0);
    return canAdd ? (
      <Button icon="plus" onClick={props.actions.onAdd}>
        {t("pj.check.add")}
      </Button>
    ) : null;
  }
  const load = tabs.progress.load;
  if (props.tab !== "progress" || load.kind !== "ready" || isEmptyMatrix(load.data)) return null;
  return (
    <ProgressTools
      matrix={load.data}
      filter={tabs.filter}
      onFilter={tabs.setFilter}
      onMark={props.onMark}
    />
  );
}
