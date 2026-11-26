import { useMemo } from "react";
import { formatNumber } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import type { TaskRow } from "../../../core/projects-service";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { EmptyState } from "../../../ui/EmptyState";
import { ErrorState } from "../../../ui/ErrorState";
import { Table } from "../../../ui/table/Table";
import { SkeletonRows } from "../SkeletonRows";
import styles from "./Project.module.css";
import { useTaskColumns } from "./task-columns";
import { type TaskActions, taskMenu } from "./task-menu";
import type { PageLoad } from "./use-project-page";

function Tasks(props: {
  tasks: TaskRow[];
  total: number;
  actions: TaskActions;
  menuOpen?: string | undefined;
}) {
  const { t, lang } = useT();
  const { tasks } = props;
  const order = useMemo(() => new Map(tasks.map((task, i) => [task.id, i])), [tasks]);
  const columns = useTaskColumns(order, props.total);
  const place = (task: TaskRow) => ({ index: order.get(task.id) ?? 0, count: tasks.length });
  return (
    <div className={cls(styles.table)}>
      <Table
        aria-label={t("pj.tab.checklist")}
        layout="fixed"
        columns={columns}
        rows={tasks}
        getRowId={(task) => task.id}
        menu={(task) => taskMenu(t, task, place(task), props.actions)}
        {...(props.menuOpen ? { menuOpen: props.menuOpen } : {})}
        labels={{
          selectAll: "",
          row: () => "",
          menu: t("common.button.more"),
          selection: t("common.selection"),
          selected: (count) => formatNumber(lang, count),
        }}
      />
    </div>
  );
}

/** The checklist tab (PJ-02): placeholders, the failure with «Retry», no tasks with «Add task», or the tasks. */
export function ChecklistTab(props: {
  load: PageLoad;
  total: number;
  actions: TaskActions;
  onRetry: () => void;
  menuOpen?: string | undefined;
}) {
  const { t } = useT();
  const { load } = props;
  if (load.kind === "loading") {
    return (
      <div className={cls(styles.body)}>
        <SkeletonRows />
      </div>
    );
  }
  if (load.kind === "error") {
    return (
      <div className={cls(styles.body)}>
        <ErrorState
          center
          title={t("pj.error.tab")}
          text={t("pj.check.error")}
          onRetry={props.onRetry}
        />
      </div>
    );
  }
  if (load.page.tasks.length === 0) {
    const add = (
      <Button kind="primary" icon="plus" onClick={props.actions.onAdd}>
        {t("pj.check.add")}
      </Button>
    );
    return (
      <div className={cls(styles.body)}>
        <EmptyState
          center
          icon="log"
          title={t("pj.check.empty.title")}
          text={t("pj.check.empty.text")}
          action={add}
        />
      </div>
    );
  }
  return (
    <Tasks
      tasks={load.page.tasks}
      total={props.total}
      actions={props.actions}
      menuOpen={props.menuOpen}
    />
  );
}
