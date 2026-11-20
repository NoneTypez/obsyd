import type { ProfileRow } from "../../core/profiles-service";

/** The group the list shows: `all`, a group id or `none` (the profiles without a group). */
export type GroupFilter = string;

/** The chosen group and the search over the name (any case). */
export function filterProfiles(
  rows: readonly ProfileRow[],
  filter: { group: GroupFilter; query: string },
): ProfileRow[] {
  const query = filter.query.trim().toLowerCase();
  return rows.filter((row) => {
    if (filter.group === "none" && row.groupId !== null) return false;
    if (filter.group !== "all" && filter.group !== "none" && row.groupId !== filter.group) {
      return false;
    }
    return !query || row.name.toLowerCase().includes(query);
  });
}

/**
 * The letters of the avatar (prototype profiles.js): a name with a number gives its first letter and the last two
 * digits of the number («F14»); another, the first letters of its first two words («CS»).
 */
export function initials(name: string): string {
  const number = name.match(/\d+/);
  if (number) return `${name.charAt(0).toUpperCase()}${number[0].slice(-2)}`;
  return name
    .replace(/[^\p{L}\p{N} ]/gu, "")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word.charAt(0))
    .join("")
    .toUpperCase();
}

/** The share of tasks done, for sorting; `null` (no tasks) sorts last. */
export function progressKey(row: ProfileRow): number | null {
  return row.tasks.total ? row.tasks.done / row.tasks.total : null;
}
