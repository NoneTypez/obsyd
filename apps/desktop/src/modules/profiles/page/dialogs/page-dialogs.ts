import { createContext, useCallback, useContext, useState } from "react";
import type { ProfilePagePreset } from "../../../../core/stub/stub-profile-page";
import type { ProxyStart } from "../../../../ui/proxy/proxy-form";
import type { RevealStart } from "../../../../ui/useSecretReveal";

/** A dialog of P04 or P05 over the page of a profile; account dialogs name their account. */
export type PageDialog =
  | { kind: "proxy-pick" }
  | { kind: "proxy-new"; start?: ProxyStart | undefined }
  | { kind: "edit" }
  | { kind: "delete" }
  | { kind: "account-add" }
  | { kind: "account-edit" | "account-remove"; accountId: string }
  | { kind: "secret"; accountId: string; start?: RevealStart | undefined };

/** The open dialog; `still` for a reference state (no focus on the controls). */
export interface OpenPageDialog {
  dialog: PageDialog;
  still: boolean;
}

/** The dialog a reference state of the page opens with. */
export function dialogOfPreset(preset: ProfilePagePreset | undefined): OpenPageDialog | null {
  if (!preset) return null;
  const still = (dialog: PageDialog) => ({ dialog, still: true });
  const { accountId } = preset;
  switch (preset.overlay) {
    case "profile-edit":
      return still({ kind: "edit" });
    case "delete-one":
      return still({ kind: "delete" });
    case "account-add":
      return still({ kind: "account-add" });
    case "account-edit":
      return still({ kind: "account-edit", accountId });
    case "secret-reveal":
      return still({ kind: "secret", accountId });
    case "secret-shown":
      return still({ kind: "secret", accountId, start: preset.shown });
    case "proxy-pick":
      return still({ kind: "proxy-pick" });
    default:
      return still({ kind: "proxy-new", start: preset.proxyStart });
  }
}

/** Which dialog of P04 is open, and the ways to open one or close it. `edit`: the page was opened by «Edit» of the
 * profiles menu (P06) and starts with the edit dialog. */
export function usePageDialogs(preset: ProfilePagePreset | undefined, edit = false) {
  const [open, setOpen] = useState<OpenPageDialog | null>(
    () => dialogOfPreset(preset) ?? (edit ? { dialog: { kind: "edit" }, still: false } : null),
  );
  const show = useCallback((dialog: PageDialog) => setOpen({ dialog, still: false }), []);
  const close = useCallback(() => setOpen(null), []);
  return { open, show, close };
}

/** Opens a dialog of the page from inside a tab (the accounts table); nothing outside a page. */
export const ShowDialog = createContext<(dialog: PageDialog) => void>(() => undefined);

export function useShowDialog() {
  return useContext(ShowDialog);
}

/** Reads the page again after a change made from inside a tab («Check» of the proxy, P05). */
export const ReloadPage = createContext<() => void>(() => undefined);

export function useReloadPage() {
  return useContext(ReloadPage);
}
