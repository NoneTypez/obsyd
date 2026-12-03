import { useEffect, useRef } from "react";
import type { BackupSaved, RestoreReport } from "../../../core/bindings";
import { useT } from "../../../core/i18n/I18nProvider";
import { useService } from "../../../core/services";
import type { SettingsDialog } from "../../../core/stub/stub-settings";
import { useToasts } from "../../../ui/Toasts";
import { useAlive } from "../../../ui/useAlive";
import { BACKUP_EXT } from "./backup-refusal";
import type { SecurityOpen } from "./use-security-tab";

interface Tab {
  setOpen: (open: SecurityOpen) => void;
  preset: SettingsDialog | undefined;
  /** Reads the tab again: a restored vault keeps its own idle time. */
  reload: () => void;
}

/**
 * The backup row (ST-08): «Export backup» opens its dialog; «Restore from backup» asks the core's «Open» first and
 * opens its dialog only for a chosen file. A success closes the dialog and says it in a toast.
 */
export function useBackup(tab: Tab) {
  const { t } = useT();
  const toasts = useToasts();
  const alive = useAlive();
  const vault = useService("vault");
  const date = useService("export")?.fileDate() ?? "";
  const exported = (saved: BackupSaved) => {
    if (!alive.current) return;
    tab.setOpen(null);
    const file = saved.name + BACKUP_EXT;
    const text = t("st.exp.done.text", { file, size: saved.sizeKb });
    toasts.show({ kind: "success", title: t("st.exp.done.title"), text });
  };
  const restored = (report: RestoreReport) => {
    if (!alive.current) return;
    tab.setOpen(null);
    tab.reload();
    const counts = {
      profiles: report.profiles,
      wallets: report.wallets,
      exchanges: report.exchangeAccounts,
    };
    toasts.show({
      kind: "success",
      title: t("st.rst.done.title"),
      text: t("st.rst.done.text", counts),
    });
  };
  const refused = () =>
    alive.current &&
    toasts.show({ kind: "error", title: t("st.sec.bk.restore"), text: t("st.error.text") });
  const pick = (typed: string, wrong: boolean) =>
    vault?.pickBackupFile().then((file) => {
      if (file && alive.current) tab.setOpen({ kind: "restore", file, typed, wrong });
      return file;
    });
  const startRestore = () => void pick("", false)?.catch(refused);
  usePresetBackup(tab.preset, { exported, restored, pick });
  return { name: `obsyd-backup-${date}`, exported, restored, startRestore };
}

interface PresetActions {
  exported: (saved: BackupSaved) => void;
  restored: (report: RestoreReport) => void;
  pick: (typed: string, wrong: boolean) => Promise<unknown> | undefined;
}

/** A reference state of the stub core walks the real calls to its step: the dialog with the file, or the toast. */
function usePresetBackup(preset: SettingsDialog | undefined, act: PresetActions) {
  const vault = useService("vault");
  const done = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, on the first show.
  useEffect(() => {
    if (done.current || preset?.kind !== "security" || !vault) return;
    done.current = true;
    const { step, typed } = preset;
    if (step === "restore" || step === "restore-error")
      void act.pick(typed.current, step !== "restore");
    if (step === "export-done")
      void vault.exportBackup(typed.current).then((s) => s && act.exported(s));
    if (step === "restore-done")
      void vault
        .pickBackupFile()
        .then(() => vault.replaceFromBackup(typed.current, typed.next))
        .then(act.restored);
  }, []);
}
