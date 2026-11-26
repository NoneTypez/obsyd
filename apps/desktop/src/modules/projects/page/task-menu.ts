import type { TaskDirection, TaskRow } from "../../../core/projects-service";
import type { MenuEntry } from "../../../ui/Menu";

/** What the checklist's buttons and menus do; the page owns the dialogs and the core. */
export interface TaskActions {
  onAdd: () => void;
  onEdit: (task: TaskRow) => void;
  onMove: (task: TaskRow, direction: TaskDirection) => void;
  onDelete: (task: TaskRow) => void;
  /** «Mark done manually» on this task (J03). */
  onMark: (task: TaskRow) => void;
}

/**
 * The one list of a task's «⋯» (prototype `task-menu`): Edit, Move up, Move down, Mark done manually, Delete. The
 * first task cannot move up and the last cannot move down.
 */
export function taskMenu(
  t: (key: string) => string,
  task: TaskRow,
  place: { index: number; count: number },
  actions: TaskActions,
): MenuEntry[] {
  return [
    { label: t("pj.taskmenu.edit"), icon: "edit", onSelect: () => actions.onEdit(task) },
    {
      label: t("pj.taskmenu.up"),
      icon: "arrow-left",
      disabled: place.index === 0,
      onSelect: () => actions.onMove(task, "up"),
    },
    {
      label: t("pj.taskmenu.down"),
      icon: "arrow-right",
      disabled: place.index === place.count - 1,
      onSelect: () => actions.onMove(task, "down"),
    },
    { label: t("pj.taskmenu.done"), icon: "check", onSelect: () => actions.onMark(task) },
    "separator",
    {
      label: t("pj.taskmenu.delete"),
      icon: "trash",
      danger: true,
      onSelect: () => actions.onDelete(task),
    },
  ];
}
