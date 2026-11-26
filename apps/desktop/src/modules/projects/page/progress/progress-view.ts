import type { ProgressMatrix, ProgressRow } from "../../../../core/projects-service";

/** «All profiles» or «Not finished» (prototype `owner=`). */
export type ProgressFilter = "all" | "incomplete";

/** Profiles that marked every task of the project. */
export function finishedCount(matrix: ProgressMatrix): number {
  return matrix.rows.filter((row) => row.done.length === matrix.tasks.length).length;
}

/** The rows of the filter, in the core's order (unfinished first). */
export function shownRows(matrix: ProgressMatrix, filter: ProgressFilter): ProgressRow[] {
  if (filter === "all") return matrix.rows;
  return matrix.rows.filter((row) => row.done.length < matrix.tasks.length);
}

/** Nothing to track: no tasks or no profiles («No tasks to track»). */
export function isEmptyMatrix(matrix: ProgressMatrix): boolean {
  return matrix.tasks.length === 0 || matrix.rows.length === 0;
}
