import type { AddressFileInfo, CsvReport } from "../../../../core/deposits-service";

/** The step a reference state opens the CSV dialog at. */
export type CsvStart = "pick" | "selected" | "loading" | "report" | "allrejected";

/** Where the CSV dialog is; `failed` shows the one line about a refused file or import. */
export type CsvStep =
  | { kind: "pick"; failed?: boolean }
  | { kind: "selected"; file: AddressFileInfo; failed?: boolean }
  | { kind: "loading"; file: AddressFileInfo; done: number; total: number }
  | { kind: "report"; report: CsvReport };

/** Whole percents, as the reference bar and its «46 %». */
export function percentOf(done: number, total: number): number {
  return total > 0 ? Math.round((done / total) * 100) : 0;
}

export const allRejected = (report: CsvReport) => report.accepted === 0;
