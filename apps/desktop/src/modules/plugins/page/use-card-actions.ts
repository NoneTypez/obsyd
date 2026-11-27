import { useEffect, useRef, useState } from "react";
import { useT } from "../../../core/i18n/I18nProvider";
import type { PluginRow, PluginsService } from "../../../core/plugins-service";
import { useService } from "../../../core/services";
import { useToasts } from "../../../ui/Toasts";

export type CardDialog = { kind: "off" | "delete"; still: boolean } | undefined;

/** The dialog a reference state opens over the card once its row is read (`overlay=plugin-off|plugin-delete`). */
function usePresetDialog(row: PluginRow | undefined, open: (dialog: CardDialog) => void) {
  const preset = useService("dev")?.plugins;
  const opened = useRef(false);
  useEffect(() => {
    if (!row || !preset || opened.current) return;
    if (preset.off === row.id) open({ kind: "off", still: true });
    else if (preset.remove === row.id) open({ kind: "delete", still: true });
    else return;
    opened.current = true;
  }, [row, preset, open]);
}

/**
 * What the head of the card does (PL-04): turning on is at once with a toast, turning off and deleting ask first
 * with the dialogs of the list. A change reads the card again.
 */
export function useCardActions(
  service: PluginsService | undefined,
  row: PluginRow | undefined,
  reload: () => void,
) {
  const { t } = useT();
  const { show } = useToasts();
  const [dialog, setDialog] = useState<CardDialog>(undefined);
  usePresetDialog(row, setDialog);
  const enable = async () => {
    if (!row) return;
    try {
      await service?.setEnabled(row.id, true);
      show({
        kind: "success",
        title: t("pl.toast.on.title", { name: row.name }),
        text: t("pl.toast.on.text"),
      });
    } finally {
      reload();
    }
  };
  return {
    dialog,
    enable: () => void enable(),
    disable: () => setDialog({ kind: "off", still: false }),
    remove: () => setDialog({ kind: "delete", still: false }),
    close: () => setDialog(undefined),
  };
}
