import type { PluginRow } from "../../core/plugins-service";

export type PluginsTab = "plugins" | "adapters";
export type StatusFilter = "all" | "on" | "off";

/** The first eight and the last four digits: a caption beside the whole hash (ADR 0080 p. 11), never a check. */
export function shortHash(hash: string): string {
  return `${hash.slice(0, 8)}…${hash.slice(-4)}`;
}

const kindOf = (tab: PluginsTab): PluginRow["kind"] => (tab === "adapters" ? "adapter" : "task");

/** Every row of a tab's kind: the count beside the tab, whatever the filter. */
export function tabCount(rows: PluginRow[], tab: PluginsTab): number {
  return rows.filter((row) => row.kind === kindOf(tab)).length;
}

/** The rows of the tab with the status, whose name or description holds the query (any case). */
export function filterPlugins(
  rows: PluginRow[],
  view: { tab: PluginsTab; filter: StatusFilter; query: string },
): PluginRow[] {
  const query = view.query.trim().toLowerCase();
  return rows.filter(
    (row) =>
      row.kind === kindOf(view.tab) &&
      (view.filter === "all" || (view.filter === "on") === row.enabled) &&
      (query === "" || `${row.name}\n${row.description}`.toLowerCase().includes(query)),
  );
}
