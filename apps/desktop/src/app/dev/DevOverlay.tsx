import { useService } from "../../core/services";
import { exportPreset } from "../../core/stub/export-presets";
import { ExportDialog } from "../../ui/export/ExportDialog";

/**
 * The overlays of the reference states that belong to no page yet, opened from `overlay=` of the stub core: the
 * export dialog (C08) in each of its states. A still shot, so the focus does not jump into it.
 */
export function DevOverlay() {
  const dev = useService("dev");
  // The wallets (W08), profiles (P06) and journal (L02) screens open their own export; the Settings one is still
  // here.
  const own = dev?.screen === "wallets" || dev?.screen === "profiles" || dev?.screen === "log";
  const preset = dev && !own ? exportPreset(dev) : undefined;
  if (!preset) return null;
  return (
    <ExportDialog
      key={dev?.overlay}
      defaultOpen
      autoFocus={false}
      start={preset.start}
      {...(preset.scope ? { scope: preset.scope } : {})}
      submitOnOpen={preset.submit}
    />
  );
}
