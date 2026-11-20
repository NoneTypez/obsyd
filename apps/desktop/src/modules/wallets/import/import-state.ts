import type { ImportSummary, KeyFileInfo, LineRefusal } from "../../../core/wallets-service";

/** The step a reference state opens the dialog at. */
export type ImportStart = "pick" | "selected" | "loading" | "report" | "allrejected";

/**
 * Where the import dialog is: choosing a file, the file chosen, the core reading it, the report. `failed` shows
 * the one line about a refused file or import (Q58).
 */
export type ImportStep =
  | { kind: "pick"; failed?: boolean }
  | { kind: "selected"; file: KeyFileInfo; failed?: boolean }
  | { kind: "loading"; file: KeyFileInfo; done: number; total: number }
  | { kind: "report"; summary: ImportSummary; failed?: boolean };

/** The catalog has three reasons (Q58): a key the core cannot take yet reads as an undetected network. */
const REASONS: Record<LineRefusal, string> = {
  Format: "wl.imp.reason.format",
  OutOfRange: "wl.imp.reason.format",
  Duplicate: "wl.imp.reason.duplicate",
  Network: "wl.imp.reason.network",
  Unsupported: "wl.imp.reason.network",
};

export function reasonKey(reason: LineRefusal): string {
  return REASONS[reason];
}

/** Whole percents, as the reference bar and its «46 %». */
export function percentOf(done: number, total: number): number {
  return total > 0 ? Math.round((done / total) * 100) : 0;
}

export function isAllRejected(summary: ImportSummary): boolean {
  return summary.accepted === 0;
}
