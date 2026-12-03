import type { BackupError } from "../../../core/bindings";

/** The extension the reference adds to a backup's name (prototype `D.settings.backupExport.ext`). */
export const BACKUP_EXT = ".obsyd";

/** How an export's refusal reads: under the field, the reference's banner of the place, or the one line. */
export type ExportRefusal = "wrong" | "place" | "other" | null;

export const exportRefusalOf = (error: unknown): ExportRefusal =>
  error === ("WrongPassword" satisfies BackupError)
    ? "wrong"
    : error === ("NotWritten" satisfies BackupError)
      ? "place"
      : "other";

/** How a restore's refusal reads: the file or its password under the field (Q39), anything else the one line. */
export type RestoreRefusal = "file" | "other" | null;

export const restoreRefusalOf = (error: unknown): RestoreRefusal =>
  error === ("WrongBackup" satisfies BackupError) ? "file" : "other";
