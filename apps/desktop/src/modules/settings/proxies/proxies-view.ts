import type { ProxyRow } from "../../../core/proxies-service";

/** The proxies whose host, scheme or port holds the search, case aside; all for an empty one. */
export function filterProxies(rows: ProxyRow[], query: string): ProxyRow[] {
  const wanted = query.trim().toLowerCase();
  if (wanted === "") return rows;
  return rows.filter((row) =>
    [row.host, row.scheme, String(row.port)].some((text) => text.toLowerCase().includes(wanted)),
  );
}

/** How many profiles use a proxy of the list (a profile has at most one). */
export function usedBy(rows: ProxyRow[]): number {
  return rows.reduce((sum, row) => sum + row.profiles, 0);
}
