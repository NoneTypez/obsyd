import type { ChainKey, ProjectInput, ProjectRow, ProjectStatus } from "./bindings";

export type { ChainKey, ProjectInput, ProjectRow, ProjectStatus };

/** The statuses of a project in the order of the reference (the status filter and the form list them so). */
export const PROJECT_STATUSES: readonly ProjectStatus[] = ["active", "claim", "new", "ended"];

/**
 * The projects of the vault (PJ-01, PJ-03, J01, ADR 0074). The list comes whole; the window filters by status,
 * searches the names and sorts. «Profiles finished» counts every profile (no participation table yet). A refused
 * call rejects with a `ProjectError` (`NameEmpty`, `NotFound`, `HasRuns`…).
 */
export interface ProjectsService {
  list: () => Promise<ProjectRow[]>;
  /** Returns the id of the new project; the name is trimmed by the core. */
  create: (project: ProjectInput) => Promise<string>;
  /** Every field and the networks at once. */
  update: (id: string, project: ProjectInput) => Promise<null>;
  /** Its tasks, networks and marks go with it; a project with runs is refused (`HasRuns`). */
  remove: (id: string) => Promise<null>;
}
