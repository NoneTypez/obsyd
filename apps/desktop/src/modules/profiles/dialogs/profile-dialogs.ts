import { useCallback, useState } from "react";
import type { ProfilesPreset } from "../../../core/stub/stub-profiles";

/** A dialog of P02 over the profiles screen; group dialogs name their group, profile dialogs their profiles. */
export type ProfileDialog =
  | { kind: "profile-new"; nameError?: boolean }
  | { kind: "group-new" }
  | { kind: "group-rename" | "group-delete"; groupId: string }
  | { kind: "move" | "delete"; profileIds: string[] };

/** The open dialog; `still` for a reference state (no focus on the controls). */
export interface OpenDialog {
  dialog: ProfileDialog;
  still: boolean;
}

/** The dialog a reference state opens with (the group menu is part of the panel, not a dialog). */
export function dialogOfPreset(preset: ProfilesPreset | undefined): OpenDialog | null {
  const still = (dialog: ProfileDialog) => ({ dialog, still: true });
  switch (preset?.overlay) {
    case "profile-new":
    case "profile-new-error":
      return still({ kind: "profile-new", nameError: preset.overlay === "profile-new-error" });
    case "group-new":
      return still({ kind: "group-new" });
    case "group-rename":
    case "group-delete":
      return still({ kind: preset.overlay, groupId: preset.group });
    case "move":
      return still({ kind: "move", profileIds: preset.selected });
    case "delete-many":
      return still({ kind: "delete", profileIds: preset.selected });
    default:
      return null;
  }
}

/** Which dialog of P02 is open, and the ways to open one or close it. */
export function useProfileDialogs(preset: ProfilesPreset | undefined) {
  const [open, setOpen] = useState<OpenDialog | null>(() => dialogOfPreset(preset));
  const show = useCallback((dialog: ProfileDialog) => setOpen({ dialog, still: false }), []);
  const close = useCallback(() => setOpen(null), []);
  return { open, show, close };
}
