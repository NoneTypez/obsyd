import { useEffect, useState } from "react";
import type { ExportPreset } from "../../core/stub/export-presets";
import { ExportDialog } from "../../ui/export/ExportDialog";

/** The export of the wallets screen: the rows it narrows to and, in a reference state, the step it opens at. */
export interface WalletsExporting {
  ids: readonly string[];
  preset?: ExportPreset;
}

const START = { sets: ["wallets" as const], focus: "wallets" as const };

/**
 * «Export CSV» of the toolbar, the selection bar and the row menu (W08, WL-11): the one export dialog of C08 with
 * the wallets set ticked; the selected rows narrow it, none exports every wallet. A reference state opens it at its
 * step as a still shot. Opened without a trigger, it gives the focus back to what had it when it opened.
 */
export function WalletsExport(props: { exporting: WalletsExporting; onClose: () => void }) {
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
  return (
    <ExportDialog
      open
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
      start={preset?.start ?? START}
      {...(ids.length > 0 ? { scope: { set: "wallets", ids } } : {})}
      {...(preset ? { submitOnOpen: preset.submit, autoFocus: false } : {})}
    />
  );
}
