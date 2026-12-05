import type { ExportSet } from "../../../core/bindings";

/** The tabs of a project card (PJ-02); the route names the open one, the checklist has none in its path. */
export const PROJECT_TABS = ["checklist", "progress", "volume", "notes"] as const;
export type ProjectTab = (typeof PROJECT_TABS)[number];

/** Every tab has its content: the checklist (J02); progress, volume and notes (J03). */
export const LIVE_TABS: readonly ProjectTab[] = PROJECT_TABS;

/** The path of a project card on a tab. */
export function projectPath(id: string, tab: ProjectTab = "checklist"): string {
  const base = `/projects/${encodeURIComponent(id)}`;
  return tab === "checklist" ? base : `${base}/${tab}`;
}

/** The tab the route names, when it has an action; anything else opens the checklist. */
export function tabOf(name: string | undefined): ProjectTab {
  return LIVE_TABS.find((tab) => tab === name) ?? "checklist";
}

/** The data set «Export CSV» ticks on a tab (O02, prototype exports.js): the checklist and the progress export
 * the tasks, the notes the projects. */
export function exportSetOf(tab: ProjectTab): ExportSet {
  if (tab === "volume") return "project_volume";
  return tab === "notes" ? "projects" : "project_tasks";
}
