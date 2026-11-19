import type {
  ExportPlace,
  ExportReport,
  ExportRequest_Deserialize,
  ExportSet,
  PreviewSet,
  SetInfo,
} from "./bindings";

export type ExportRequest = ExportRequest_Deserialize;

/**
 * The CSV export of the core (O01, ADR 0033), as the export dialog (C08) uses it. The window never passes a path
 * and never gets a secret: the core shows the system dialog and keeps the place, a gated preview cell is `null`,
 * and a refused call rejects with an `ExportError`.
 */
export interface ExportService {
  /** Every data set with its row count and columns; a `gated` column needs the password and the word. */
  sets: () => Promise<SetInfo[]>;
  /** A few rows of each chosen set; a gated cell is `null`. */
  preview: (request: ExportRequest) => Promise<PreviewSet[]>;
  /** "Save as" for one set, "Choose folder" for several; `null` when the system dialog was closed. */
  pickPlace: (sets: ExportSet[]) => Promise<ExportPlace | null>;
  /** Writes the chosen sets to the picked place; the password and the word only for gated columns. */
  run: (
    request: ExportRequest,
    password: string | null,
    word: string | null,
  ) => Promise<ExportReport>;
  /** The local date the core puts in file names, `YYYY-MM-DD`. */
  fileDate: () => string;
}

/** The name the core gives the file of one set (ADR 0022): `obsyd-<set>-<date>.csv`. */
export function exportFileName(set: ExportSet, date: string): string {
  return `obsyd-${set.replace(/_/g, "-")}-${date}.csv`;
}

/** The folder the core creates for several sets (ADR 0022): `obsyd-export-<date>`. */
export function exportFolderName(date: string): string {
  return `obsyd-export-${date}`;
}
