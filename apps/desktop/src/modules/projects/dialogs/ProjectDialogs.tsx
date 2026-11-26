import type { ProjectsService } from "../../../core/projects-service";
import { DeleteProjectDialog } from "./DeleteProjectDialog";
import { ProjectFormDialog } from "./ProjectFormDialog";
import type { OpenDialog } from "./project-dialogs";

/** The one open dialog of the projects screen; after a change the screen reads the list again. */
export function ProjectDialogs(props: {
  open: OpenDialog | undefined;
  service: ProjectsService | undefined;
  onClose: () => void;
  onDone: () => void;
}) {
  if (!props.open) return null;
  const { dialog, still } = props.open;
  const done = () => {
    props.onClose();
    props.onDone();
  };
  const common = { service: props.service, onClose: props.onClose, onDone: done };
  if (dialog.kind === "delete")
    return <DeleteProjectDialog {...common} row={dialog.row} still={still} />;
  const start = { nameError: dialog.kind === "new" && dialog.nameError === true, still };
  const row = dialog.kind === "edit" ? dialog.row : undefined;
  return <ProjectFormDialog key={row?.id ?? "new"} {...common} row={row} start={start} />;
}
