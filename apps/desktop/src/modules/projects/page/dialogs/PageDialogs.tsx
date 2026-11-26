import type { ProjectPage, ProjectRow, ProjectsService } from "../../../../core/projects-service";
import { DeleteProjectDialog } from "../../dialogs/DeleteProjectDialog";
import { ProjectFormDialog } from "../../dialogs/ProjectFormDialog";
import { DeleteTaskDialog } from "./DeleteTaskDialog";
import { MarkDoneDialog } from "./MarkDoneDialog";
import type { OpenDialog } from "./page-dialogs";
import { TaskFormDialog } from "./TaskFormDialog";

/**
 * The one open dialog of a project card: the project's «Edit» and «Delete» of J01, and the task dialogs. After a
 * change (J03: a mark too) the card reads its summary and its tab again; a deleted project sends the person to the list.
 */
export function PageDialogs(props: {
  open: OpenDialog | undefined;
  service: ProjectsService | undefined;
  row: ProjectRow;
  page: ProjectPage | undefined;
  onClose: () => void;
  onChanged: () => void;
  onDeleted: () => void;
}) {
  if (!props.open) return null;
  const { dialog, still } = props.open;
  const done = (after: () => void) => () => {
    props.onClose();
    after();
  };
  const common = { service: props.service, onClose: props.onClose, onDone: done(props.onChanged) };
  if (dialog.kind === "project-edit")
    return <ProjectFormDialog {...common} row={props.row} start={{ nameError: false, still }} />;
  if (dialog.kind === "project-delete")
    return (
      <DeleteProjectDialog
        {...common}
        row={props.row}
        still={still}
        onDone={done(props.onDeleted)}
      />
    );
  if (dialog.kind === "mark") {
    const start = { task: dialog.task, kind: dialog.wallet ? "wallet" : "profile", still } as const;
    return <MarkDoneDialog {...common} projectId={props.row.id} start={start} />;
  }
  if (dialog.kind === "task-delete")
    return <DeleteTaskDialog {...common} task={dialog.task} still={still} />;
  const task = dialog.kind === "task-edit" ? dialog.task : undefined;
  const start = { labelError: dialog.kind === "task-new" && dialog.labelError === true, still };
  return (
    <TaskFormDialog
      key={task?.id ?? "new"}
      {...common}
      projectId={props.row.id}
      plugins={props.page?.plugins ?? []}
      task={task}
      start={start}
    />
  );
}
