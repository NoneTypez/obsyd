import { useEffect, useState } from "react";
import type { BackupFileInfo } from "../../../core/bindings";
import { useT } from "../../../core/i18n/I18nProvider";
import { useService } from "../../../core/services";
import type { SecurityTyped, SettingsDialog } from "../../../core/stub/stub-settings";
import { useReadyHold } from "../../../ui/ReadySignal";
import { useToasts } from "../../../ui/Toasts";
import { useAlive } from "../../../ui/useAlive";

/** The idle times the window offers (prototype `D.settings.autolockOptions`); the core keeps 5 minutes to 2 hours. */
export const AUTO_LOCK_OPTIONS: readonly number[] = [5, 15, 30, 60, 120];

/**
 * What stands open over the tab: «Change password», «Create new key» (with the new key once issued), «Export
 * backup» (`failed`: the place could not be written) or «Restore from backup» of the chosen file.
 */
export type SecurityOpen =
  | { kind: "password"; typed: SecurityTyped; wrong: boolean }
  | { kind: "key"; typed: SecurityTyped; wrong: boolean; key?: string | undefined }
  | { kind: "export"; typed: string; failed: boolean }
  | { kind: "restore"; file: BackupFileInfo; typed: string; wrong: boolean }
  | null;

const EMPTY: SecurityTyped = { current: "", next: "" };

/** A reference state of the stub core opens its dialog as the prototype draws it. */
export function openOf(preset: SettingsDialog | undefined): SecurityOpen {
  if (preset?.kind !== "security") return null;
  const wrong = preset.step.endsWith("-error");
  if (preset.step === "export" || preset.step === "export-error")
    return { kind: "export", typed: preset.typed.current, failed: wrong };
  // A restore opens after the stub core's «Open» (`useBackup`); a success opens nothing.
  if (preset.step.startsWith("restore") || preset.step === "export-done") return null;
  if (preset.step.startsWith("password")) return { kind: "password", typed: preset.typed, wrong };
  return { kind: "key", typed: preset.typed, wrong, key: preset.key };
}

/** The tab's state: the idle time the core keeps, the open dialog, and the vault the dialogs ask. */
export function useSecurityTab() {
  const { t } = useT();
  const toasts = useToasts();
  const alive = useAlive();
  const vault = useService("vault");
  const preset = useService("dev")?.settings?.dialog;
  const [minutes, setMinutes] = useState<number | null>(null);
  const [reads, setReads] = useState(0);
  const [open, setOpen] = useState<SecurityOpen>(() => openOf(preset));
  useReadyHold(minutes === null && vault !== undefined);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `reads` asks again after a restore replaced the vault.
  useEffect(() => {
    vault
      ?.status()
      .then((status) => alive.current && setMinutes(status.autoLockMinutes))
      .catch(() => undefined);
  }, [vault, reads]);
  const choose = (next: number) => {
    const before = minutes;
    setMinutes(next);
    vault?.setAutoLockMinutes(next).catch(() => {
      if (!alive.current) return;
      setMinutes(before);
      // The refused write names the setting and says nothing changed.
      toasts.show({ kind: "error", title: t("st.sec.lock.label"), text: t("st.error.text") });
    });
  };
  const start = (kind: "password" | "key") => setOpen({ kind, typed: EMPTY, wrong: false });
  const startExport = () => setOpen({ kind: "export", typed: "", failed: false });
  const reload = () => setReads((n) => n + 1);
  return {
    vault,
    minutes,
    choose,
    open,
    setOpen,
    start,
    startExport,
    reload,
    preset,
    fromPreset: preset?.kind === "security",
  };
}
