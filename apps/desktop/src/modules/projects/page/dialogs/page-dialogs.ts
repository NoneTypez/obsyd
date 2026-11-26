import { useCallback, useEffect, useState } from "react";
import type { TaskRow } from "../../../../core/projects-service";
import type { ProjectPagePreset } from "../../../../core/stub/stub-project-page";

/** The open dialog of a project card. */
export type PageDialog =
  | { kind: "project-edit" }
  | { kind: "project-delete" }
  | { kind: "task-new"; labelError?: boolean }
  | { kind: "task-edit"; task: TaskRow }
  | { kind: "task-delete"; task: TaskRow };

/** The open dialog; `still` for a reference state (no focus on the controls). */
export interface OpenDialog {
  dialog: PageDialog;
  still: boolean;
}

// The dialogs a reference state opens at once; the task ones wait for their task.
const AT_ONCE: Partial<Record<ProjectPagePreset["overlay"], PageDialog>> = {
  "project-edit": { kind: "project-edit" },
  "project-delete": { kind: "project-delete" },
  "task-add": { kind: "task-new" },
  "task-add-error": { kind: "task-new", labelError: true },
};

/**
 * The dialogs of the card. A reference state opens its dialog at once, or, for a task, once the checklist holds
 * that task; `menuOpen` is the task whose menu the reference holds open.
 */
export function usePageDialogs(
  preset: ProjectPagePreset | undefined,
  tasks: TaskRow[] | undefined,
) {
  const [open, setOpen] = useState<OpenDialog | undefined>(() => {
    const dialog = preset ? AT_ONCE[preset.overlay] : undefined;
    return dialog ? { dialog, still: true } : undefined;
  });
  const show = useCallback((dialog: PageDialog, still = false) => setOpen({ dialog, still }), []);
  const waiting = preset?.overlay === "task-edit" || preset?.overlay === "task-delete";
  useEffect(() => {
    const task = waiting ? tasks?.find((candidate) => candidate.id === preset?.task) : undefined;
    if (!task) return;
    show({ kind: preset?.overlay === "task-edit" ? "task-edit" : "task-delete", task }, true);
  }, [waiting, tasks, preset, show]);
  const menuOpen = preset?.overlay === "task-menu" ? preset.task : undefined;
  return { open, show, close: () => setOpen(undefined), menuOpen };
}
