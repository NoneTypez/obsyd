import { useCallback, useState } from "react";
import type { ProjectRow } from "../../../core/projects-service";
import type { ProjectsPreset } from "../../../core/stub/stub-projects";

/** The open dialog of the projects screen. */
export type ProjectDialog =
  | { kind: "new"; nameError?: boolean }
  | { kind: "edit"; row: ProjectRow }
  | { kind: "delete"; row: ProjectRow };

/** The open dialog; `still` for a reference state (no focus on the controls). */
export interface OpenDialog {
  dialog: ProjectDialog;
  still: boolean;
}

/** The dialog a reference state opens with: the new project (with its error) at once; a deletion once the list
 * holds its project. */
function startOf(preset: ProjectsPreset | undefined): OpenDialog | undefined {
  if (preset?.overlay === "project-new" || preset?.overlay === "project-new-error") {
    return {
      dialog: { kind: "new", nameError: preset.overlay === "project-new-error" },
      still: true,
    };
  }
  return undefined;
}

export function useProjectDialogs(preset: ProjectsPreset | undefined) {
  const [open, setOpen] = useState<OpenDialog | undefined>(() => startOf(preset));
  const show = useCallback(
    (dialog: ProjectDialog, still = false) => setOpen({ dialog, still }),
    [],
  );
  return { open, show, close: () => setOpen(undefined) };
}
