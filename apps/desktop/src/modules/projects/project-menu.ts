import type { ProjectRow } from "../../core/projects-service";
import type { MenuEntry } from "../../ui/Menu";

export interface ProjectActions {
  onOpen: (row: ProjectRow) => void;
  onEdit: (row: ProjectRow) => void;
  onDelete: (row: ProjectRow) => void;
}

/**
 * The one list of a project's «⋯» (prototype `project-menu`): Open leads to the project card (J02), Edit and Delete
 * open their dialogs; «Start a run» (RN) is drawn without action until its task (Q55).
 */
export function projectMenu(
  t: (key: string) => string,
  row: ProjectRow,
  actions: ProjectActions,
): MenuEntry[] {
  return [
    { label: t("pj.menu.open"), icon: "projects", onSelect: () => actions.onOpen(row) },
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
