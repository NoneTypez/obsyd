import { useMemo } from "react";
import { useT } from "../../../core/i18n/I18nProvider";
import type { TaskRow } from "../../../core/projects-service";
import { cls } from "../../../ui/cls";
import { Pill } from "../../../ui/Pill";
import type { TableColumn } from "../../../ui/table/types";
import { ProgressCell } from "../ProgressCell";
import styles from "./Project.module.css";

/** The plugin of a task with its version, or «Manual» for a task marked by hand. */
function Plugin(props: { task: TaskRow }) {
  const { t } = useT();
  const { plugin } = props.task;
  if (!plugin) return <Pill icon={null}>{t("pj.check.manual")}</Pill>;
  return (
    <span className={cls(styles.plugin)}>
      <Pill kind="run" icon={null}>
        {plugin.name}
      </Pill>
      <span className={cls(styles.muted)}>v{plugin.version}</span>
    </span>
  );
}

/** The columns of the checklist (PJ-02): place, task, plugin, profiles done; widths of prototype `.tbl--fixed`. */
export function useTaskColumns(order: Map<string, number>, total: number): TableColumn<TaskRow>[] {
  const { t } = useT();
  return useMemo(
    () => [
      {
        id: "order",
        header: t("pj.check.col.order"),
        cell: (task) => <span className={cls(styles.muted)}>{(order.get(task.id) ?? 0) + 1}</span>,
        width: "var(--space-10)",
      },
      {
        id: "task",
        header: t("pj.check.col.task"),
        cell: (task) => <span className={cls(styles.ellipsis)}>{task.label}</span>,
        title: (task) => task.label,
      },
      {
        id: "plugin",
        header: t("pj.check.col.plugin"),
        cell: (task) => <Plugin task={task} />,
        width: "22%",
      },
      {
        id: "progress",
        header: t("pj.check.col.progress"),
        cell: (task) => <ProgressCell done={task.done} total={total} />,
        width: "24%",
      },
    ],
    [t, order, total],
  );
}
