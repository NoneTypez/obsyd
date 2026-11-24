import type { ProfileGroups, ProfileRow, ProfilesService } from "../../../core/profiles-service";
import { DeleteProfilesDialog } from "./DeleteProfilesDialog";
import { GroupDeleteDialog, GroupNameDialog } from "./GroupDialogs";
import { MoveDialog } from "./MoveDialog";
import { NewProfileDialog } from "./NewProfileDialog";
import type { OpenDialog, ProfileDialog } from "./profile-dialogs";

/** The open dialog of P02. `onDone` says which change was made; the page reads the core again. */
export function ProfileDialogs(props: {
  open: OpenDialog | null;
  service: ProfilesService | undefined;
  groups: ProfileGroups | undefined;
  rows: readonly ProfileRow[];
  onClose: () => void;
  onDone: (dialog: ProfileDialog) => void;
}) {
  const { open, service, groups, onClose } = props;
  if (!open) return null;
  const { dialog, still } = open;
  const done = () => {
    onClose();
    props.onDone(dialog);
  };
  const common = { service, still, onClose, onDone: done };
  switch (dialog.kind) {
    case "profile-new": {
      const start = { nameError: dialog.nameError === true, still };
      return <NewProfileDialog {...common} groups={groups} start={start} />;
    }
    case "group-new":
    case "group-rename": {
      const names = (groups?.groups ?? []).map((g) => g.name);
      const group = dialog.kind === "group-rename" ? groupOf(groups, dialog.groupId) : undefined;
      if (dialog.kind === "group-rename" && !group) return null;
      return <GroupNameDialog {...common} names={names} {...(group ? { group } : {})} />;
    }
    case "group-delete": {
      const group = groupOf(groups, dialog.groupId);
      return group ? <GroupDeleteDialog {...common} group={group} /> : null;
    }
    case "move":
      return <MoveDialog {...common} groups={groups} profileIds={dialog.profileIds} />;
    case "delete": {
      const only = dialog.profileIds.length === 1 ? dialog.profileIds[0] : undefined;
      const name = props.rows.find((row) => row.id === only)?.name;
      return <DeleteProfilesDialog {...common} profileIds={dialog.profileIds} name={name} />;
    }
  }
}

function groupOf(groups: ProfileGroups | undefined, id: string) {
  return groups?.groups.find((g) => g.id === id);
}
