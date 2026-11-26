/** The tabs of a project card (PJ-02); the route names the open one, the checklist has none in its path. */
export const PROJECT_TABS = ["checklist", "progress", "volume", "notes"] as const;
export type ProjectTab = (typeof PROJECT_TABS)[number];

/** The tabs drawn with an action: the checklist (J02); progress, volume and notes come with J03 (Q55). */
export const LIVE_TABS: readonly ProjectTab[] = ["checklist"];

/** The path of a project card on a tab. */
export function projectPath(id: string, tab: ProjectTab = "checklist"): string {
  const base = `/projects/${encodeURIComponent(id)}`;
  return tab === "checklist" ? base : `${base}/${tab}`;
}

/** The tab the route names, when it has an action; anything else opens the checklist. */
export function tabOf(name: string | undefined): ProjectTab {
  return LIVE_TABS.find((tab) => tab === name) ?? "checklist";
}
