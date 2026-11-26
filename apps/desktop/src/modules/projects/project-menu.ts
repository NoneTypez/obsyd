import type { ProjectRow } from "../../core/projects-service";
import type { MenuEntry } from "../../ui/Menu";

export interface ProjectActions {
  onEdit: (row: ProjectRow) => void;
  onDelete: (row: ProjectRow) => void;
}

/**
 * The one list of a project's «⋯» (prototype `project-menu`): Open (the project card, J02) and «Start a run» (RN) are
 * drawn without action until their tasks (Q55); Edit and Delete open their dialogs.
 */
export function projectMenu(
  t: (key: string) => string,
  row: ProjectRow,
  actions: ProjectActions,
): MenuEntry[] {
  return [
    { label: t("pj.menu.open"), icon: "projects" },
    { label: t("pj.menu.edit"), icon: "edit", onSelect: () => actions.onEdit(row) },
    { label: t("pj.menu.run"), icon: "runs" },
    "separator",
    {
      label: t("pj.menu.delete"),
      icon: "trash",
      danger: true,
      onSelect: () => actions.onDelete(row),
    },
  ];
}
