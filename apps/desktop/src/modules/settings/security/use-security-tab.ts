import { useEffect, useState } from "react";
import { useT } from "../../../core/i18n/I18nProvider";
import { useService } from "../../../core/services";
import type { SecurityTyped, SettingsDialog } from "../../../core/stub/stub-settings";
import { useReadyHold } from "../../../ui/ReadySignal";
import { useToasts } from "../../../ui/Toasts";
import { useAlive } from "../../../ui/useAlive";

/** The idle times the window offers (prototype `D.settings.autolockOptions`); the core keeps 5 minutes to 2 hours. */
export const AUTO_LOCK_OPTIONS: readonly number[] = [5, 15, 30, 60, 120];

/** What stands open over the tab: «Change password», or «Create new key» (with the new key once issued). */
export type SecurityOpen =
  | { kind: "password"; typed: SecurityTyped; wrong: boolean }
  | { kind: "key"; typed: SecurityTyped; wrong: boolean; key?: string | undefined }
  | null;

const EMPTY: SecurityTyped = { current: "", next: "" };

/** A reference state of the stub core opens its dialog as the prototype draws it. */
export function openOf(preset: SettingsDialog | undefined): SecurityOpen {
  if (preset?.kind !== "security") return null;
  const wrong = preset.step.endsWith("-error");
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
  const [open, setOpen] = useState<SecurityOpen>(() => openOf(preset));
  useReadyHold(minutes === null && vault !== undefined);
  useEffect(() => {
    vault
      ?.status()
      .then((status) => alive.current && setMinutes(status.autoLockMinutes))
      .catch(() => undefined);
  }, [vault]);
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
  return { vault, minutes, choose, open, setOpen, start, fromPreset: preset?.kind === "security" };
}
