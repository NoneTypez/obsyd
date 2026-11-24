/** The tabs of a profile page (PR-02); the route names the open one, the overview has none in its path. */
export const PROFILE_TABS = ["overview", "accounts", "proxy", "projects", "notes"] as const;
export type ProfileTab = (typeof PROFILE_TABS)[number];

/** The path of a profile page on a tab. */
export function profilePath(id: string, tab: ProfileTab = "overview"): string {
  const base = `/profiles/${encodeURIComponent(id)}`;
  return tab === "overview" ? base : `${base}/${tab}`;
}

/** The tab the route names; anything else opens the overview. */
export function tabOf(name: string | undefined): ProfileTab {
  return PROFILE_TABS.find((tab) => tab === name) ?? "overview";
}

/** The catalog word of an account kind: the core stores `other`, the catalog calls it `misc`. */
export function accountKindKey(kind: string): string {
  return `pr.acc.kind.${kind === "other" ? "misc" : kind}`;
}
