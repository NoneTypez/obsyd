import { useEffect, useState } from "react";
import type { ExportPreset } from "../../core/stub/export-presets";
import { ExportDialog } from "../../ui/export/ExportDialog";

/** The export of the profiles screen: the profiles it narrows to and, in a reference state, the step it opens at. */
export interface ProfilesExporting {
  ids: readonly string[];
  preset?: ExportPreset;
}

const START = { sets: ["profiles" as const], focus: "profiles" as const };

/**
 * «Export CSV» of the toolbar, the selection bar and the row menu (P06, PR-10): the one export dialog of C08 with
 * the profiles set ticked; the selected profiles narrow it, none exports every profile. Its secret columns (the
 * proxy password, the account secrets, the private keys of the wallets) start off and come only with the master
 * password and the word (O01). A reference state opens it at its step as a still shot. Opened without a trigger,
 * it gives the focus back to what had it when it opened.
 */
export function ProfilesExport(props: { exporting: ProfilesExporting; onClose: () => void }) {
  const { ids, preset } = props.exporting;
  const [opener] = useState(() => document.activeElement);
  // Radix gives the focus to the trigger only; after it unmounts, the opener gets it back.
  useEffect(
    () => () => {
      setTimeout(() => {
        if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
      }, 0);
    },
    [opener],
  );
  const scope =
    preset?.scope ?? (ids.length > 0 ? { set: "profiles" as const, ids: [...ids] } : undefined);
  return (
    <ExportDialog
      open
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
      start={preset?.start ?? START}
      {...(scope ? { scope } : {})}
      {...(preset ? { submitOnOpen: preset.submit, autoFocus: false } : {})}
    />
  );
}
