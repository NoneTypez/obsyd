import { useMemo, useState } from "react";
import { useService } from "../../core/services";
import { createSelectionStore } from "../../ui/table/selection";
import type { ProfileDialog } from "./dialogs/profile-dialogs";
import { useProfileDialogs } from "./dialogs/profile-dialogs";
import { filterProfiles, type GroupFilter } from "./profiles-view";
import { useProfiles } from "./use-profiles";

/**
 * The state of the profiles screen: the core's list and panel, the group filter, the search, the selected rows (the
 * one store of the table, the selection bar and the dialogs) and the open dialog of P02. After a change the core is
 * read again; a move or a deletion clears the selection, a deleted current group shows every profile again.
 */
export function useProfilesScreen() {
  const service = useService("profiles");
  const dev = useService("dev");
  const preset = dev?.profiles;
  const { load, groups, retry, reload } = useProfiles(service);
  const [group, setGroup] = useState<GroupFilter>(preset?.group ?? "all");
  const [query, setQuery] = useState("");
  const selection = useMemo(() => createSelectionStore(), []);
  const dialogs = useProfileDialogs(preset);
  const rows = useMemo(
    () => (load.kind === "ready" ? filterProfiles(load.rows, { group, query }) : []),
    [load, group, query],
  );
  const names = useMemo(
    () => new Map((groups?.groups ?? []).map((g) => [g.id, g.name] as const)),
    [groups],
  );
  const changed = (dialog: ProfileDialog) => {
    if (dialog.kind === "move" || dialog.kind === "delete") selection.getState().clear();
    if (dialog.kind === "group-delete" && dialog.groupId === group) setGroup("all");
    reload();
  };
  const handlers = {
    onMove: (profileIds: string[]) => dialogs.show({ kind: "move", profileIds }),
    onDelete: (profileIds: string[]) => dialogs.show({ kind: "delete", profileIds }),
  };
  return {
    service,
    dev,
    preset,
    load,
    groups,
    retry,
    group,
    setGroup,
    query,
    setQuery,
    selection,
    dialogs,
    rows,
    names,
    changed,
    handlers,
  };
}
