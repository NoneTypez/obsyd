import type { GenerationReport } from "../../../core/wallets-service";

/** The form of the first step: the ticked networks (stored keys) and the count as typed. */
export interface GenerateForm {
  chains: string[];
  count: string;
}

/** The step a reference state opens the dialog at. */
export type GenerateStart = "config" | "preview" | "progress";

/** Where the dialog is: the form, its preview, the running batch, or the result. */
export type GenerateStep =
  | { kind: "config" }
  | { kind: "preview" }
  | { kind: "progress"; done: number; total: number }
  | { kind: "done"; count: number };

// The core makes 1 to 1000 wallets per network (ADR 0036).
const MAX = 1000;

/** The typed count as a whole number from 1 to 1000, or `null`. */
export function countOf(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const count = Number(trimmed);
  return count >= 1 && count <= MAX ? count : null;
}

export function canPreview(form: GenerateForm): boolean {
  return form.chains.length > 0 && countOf(form.count) !== null;
}

/** Every ticked network times the count; 0 while the count is not valid. */
export function totalOf(form: GenerateForm): number {
  return form.chains.length * (countOf(form.count) ?? 0);
}

/** Ticks or unticks a network; the chosen ones keep the order of the offered list. */
export function toggle(chains: string[], chain: string, on: boolean, offered: string[]): string[] {
  const next = new Set(chains);
  if (on) next.add(chain);
  else next.delete(chain);
  return offered.filter((key) => next.has(key));
}

export function createdOf(report: Pick<GenerationReport, "created">): number {
  return report.created.reduce((sum, row) => sum + row.count, 0);
}
