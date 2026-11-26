import type { ProjectRow, ProjectStatus } from "../../core/projects-service";
import type { StatusFilter } from "../../core/stub/stub-projects";
import type { PillKind } from "../../ui/Pill";

export type { StatusFilter };

/** The rows of a status (or all) whose name holds the search, whatever the case. */
export function filterProjects(
  rows: readonly ProjectRow[],
  filter: { status: StatusFilter; query: string },
): ProjectRow[] {
  const query = filter.query.trim().toLocaleLowerCase();
  return rows.filter(
    (row) =>
      (filter.status === "all" || row.status === filter.status) &&
      (!query || row.name.toLocaleLowerCase().includes(query)),
  );
}

/** The share of profiles that finished; a project that counts no profile sorts last. */
export function progressKey(row: ProjectRow): number {
  const { done, total } = row.profiles;
  return total ? done / total : -1;
}

/** The pill of a status as the reference draws it: a claim as done, an active project as running, others plain. */
export function statusPill(status: ProjectStatus): { kind?: PillKind; key: string } {
  if (status === "claim") return { kind: "done", key: "dash.status.claim" };
  if (status === "active") return { kind: "run", key: "dash.status.active" };
  return { key: status === "ended" ? "pj.status.ended" : `dash.status.${status}` };
}

/** The word of a status in the filter and the form (the reference has no `dash.status.ended`). */
export function statusKey(status: ProjectStatus): string {
  return status === "ended" ? "pj.status.ended" : `dash.status.${status}`;
}
