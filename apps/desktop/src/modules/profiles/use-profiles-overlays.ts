import { useCallback, useState } from "react";
import { useNavigate } from "react-router";
import type { ProfileRow } from "../../core/profiles-service";
import type { ProfilesPreset } from "../../core/stub/stub-profiles";
import type { ProfileDialog } from "./dialogs/profile-dialogs";
import { useProfileTransfer } from "./menu/ProfileTransfer";
import type { ProfileActions } from "./menu/use-profile-menu";
import type { ProfilesExporting } from "./ProfilesExport";

/**
 * The overlays of the profiles screen beyond the dialogs of P02 (P06): the export and the transfer, and what the
 * rows, their menu and the selection bar do. Open and edit lead to the page of the profile (edit opens its dialog
 * there, P04).
 */
export function useProfilesOverlays(
  preset: ProfilesPreset | undefined,
  show: (dialog: ProfileDialog) => void,
) {
  const navigate = useNavigate();
  const [exporting, setExporting] = useState<ProfilesExporting | null>(() =>
    preset?.export ? { ids: [], preset: preset.export } : null,
  );
  const transfer = useProfileTransfer(preset?.transfer);
  const openExport = useCallback((ids: readonly string[]) => setExporting({ ids }), []);
  const actions: ProfileActions = {
    onOpen: (row: ProfileRow) => navigate(`/profiles/${row.id}`),
    onEdit: (row: ProfileRow) => navigate(`/profiles/${row.id}`, { state: { edit: true } }),
    onMove: (profileIds) => show({ kind: "move", profileIds }),
    onDelete: (profileIds) => show({ kind: "delete", profileIds }),
    onExport: openExport,
    onTransfer: transfer.open,
  };
  return { exporting, closeExport: () => setExporting(null), openExport, transfer, actions };
}
