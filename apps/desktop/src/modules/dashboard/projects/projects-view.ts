import type { ProjectProgress } from "../../../core/bindings";
import type { ProjectRow, ProjectStatus } from "../../../core/projects-service";
import type { PillKind } from "../../../ui/Pill";

/** The projects that go on (an ended one has no word on the dashboard), in the core's order. */
export function shownProjects(rows: ProjectRow[]): ProjectRow[] {
  return rows.filter((row) => row.status !== "ended");
}

/** The status pill of the projects screen (J01): claim open is done, active runs, new is neutral. */
export function statusPill(status: Exclude<ProjectStatus, "ended">): {
  kind?: PillKind;
  key: string;
} {
  if (status === "claim") return { kind: "done", key: "dash.status.claim" };
  if (status === "active") return { kind: "run", key: "dash.status.active" };
  return { key: `dash.status.${status}` };
}

/** The profiles that finished, in whole percent (the reference rounds it). */
export function donePercent(profiles: ProjectProgress): number {
  return profiles.total > 0 ? Math.round((profiles.done / profiles.total) * 100) : 0;
}
