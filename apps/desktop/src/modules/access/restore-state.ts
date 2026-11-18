import { useEffect, useRef, useState } from "react";
import type { BackupFileInfo, RestoreReport } from "../../core/bindings";
import type { VaultService } from "../../core/services";
import type { RestorePreset } from "../../core/stub/access-presets";

/**
 * Every refusal that has to do with the file or the password it is opened with: the catalog has one sentence for
 * them (Q39). Other failures only stop the bar, the form stays and the person can try again (Q37).
 */
const FILE_OR_PASSWORD = new Set<unknown>([
  "WrongBackupPassword",
  "BackupDamaged",
  "NotABackup",
  "BackupFromNewerVersion",
  "PasswordTooShort",
  "PasswordNeedsLettersAndDigits",
  "Corrupt",
]);

/**
 * The state of the restore screen (ADR 0032): the file the core picked (only its name and size reach the window),
 * the backup password typed here and nowhere else, the bar while the core works, and the result.
 */
export function useRestore(vault: VaultService | undefined, preset: RestorePreset | undefined) {
  const [file, setFile] = useState<BackupFileInfo | undefined>(preset?.file);
  const [password, setPasswordValue] = useState(preset?.password ?? "");
  const [refused, setRefused] = useState(preset?.refused ?? false);
  const [percent, setPercent] = useState<number | undefined>(preset?.percent);
  const [report, setReport] = useState<RestoreReport | undefined>(preset?.report);
  const stopListening = useRef<() => void>(() => undefined);
  useEffect(() => () => stopListening.current(), []);

  const pick = async () => {
    if (!vault) return;
    try {
      const chosen = await vault.pickBackupFile();
      if (!chosen) return;
      setFile(chosen);
      setRefused(false);
    } catch {
      // The core could not read the file: the first step stays, and the person can choose again.
    }
  };

  const submit = async () => {
    if (!vault || !file || password === "" || percent !== undefined) return;
    setPercent(0);
    setRefused(false);
    stopListening.current = vault.onRestoreProgress(setPercent);
    try {
      const restored = await vault.restoreBackup(password);
      setPasswordValue("");
      setReport(restored);
    } catch (error) {
      setRefused(FILE_OR_PASSWORD.has(error));
    } finally {
      stopListening.current();
      setPercent(undefined);
    }
  };

  return {
    file,
    password,
    refused,
    percent,
    report,
    pick,
    submit,
    setPassword: (value: string) => {
      setPasswordValue(value);
      setRefused(false);
    },
  };
}
