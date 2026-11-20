import type { GroupRow, ProfileGroups, ProfileRow, ProfilesService } from "../profiles-service";
import type { ScreenSelection } from "./dev-params";
import { DEMO_GROUPS, demoProfiles } from "./profiles-demo";

/** How the profiles screen opens in a reference state: the group, the selected rows and the sort. */
export interface ProfilesPreset {
  /** `all`, a group id or `none` (no group). */
  group: string;
  /** The rows that start selected: the first three of the shown order. */
  selected: string[];
  /** A column the reference sorts by, instead of the default (value, descending). */
  sort?: { id: string; desc: boolean };
}

// The reference names its sort columns `name`, `usd` and `progress`; the table calls them so.
const COLUMN: Record<string, string> = { name: "name", usd: "value", progress: "progress" };

const KEYS: Record<string, (row: ProfileRow) => number | string> = {
  name: (row) => row.name,
  value: (row) => Number(row.usd?.raw ?? -1),
  progress: (row) => (row.tasks.total ? row.tasks.done / row.tasks.total : -1),
};

/** The first `count` rows of an order (ties keep the order of the data, as the table does). */
function firstOf(rows: ProfileRow[], sort: { id: string; desc: boolean }, count: number): string[] {
  const key = KEYS[sort.id] ?? KEYS.value;
  if (!key) return [];
  const sign = sort.desc ? -1 : 1;
  const compare = (a: ProfileRow, b: ProfileRow) => {
    const x = key(a);
    const y = key(b);
    return x < y ? -sign : x > y ? sign : 0;
  };
  return [...rows]
    .sort(compare)
    .slice(0, count)
    .map((row) => row.id);
}

export function profilesPreset(dev: ScreenSelection): ProfilesPreset | undefined {
  if (dev.screen !== "profiles") return undefined;
  const group = dev.state === "group-empty" ? "cold" : "all";
  const column = COLUMN[dev.extra.by ?? ""];
  const ordered = dev.extra.sort === "asc" || dev.extra.sort === "desc";
  const sort = column && ordered ? { id: column, desc: dev.extra.sort === "desc" } : undefined;
  const picked = dev.state === "selected";
  const shown = sort ?? { id: "value", desc: true };
  const preset: ProfilesPreset = {
    group,
    selected: picked ? firstOf(listOf(dev.state), shown, 3) : [],
  };
  if (sort) preset.sort = sort;
  return preset;
}

function listOf(state: string | undefined): ProfileRow[] {
  if (state === "empty") return [];
  if (state === "long" || state === "many") return demoProfiles(state);
  return demoProfiles("normal");
}

function counts(groups: GroupRow[], empty: boolean): ProfileGroups {
  const zero = (g: GroupRow) => ({ ...g, count: 0 });
  return {
    groups: empty ? groups.map(zero) : groups.map((g) => ({ ...g })),
    ungrouped: empty ? 0 : DEMO_GROUPS.ungrouped,
    total: empty ? 0 : DEMO_GROUPS.total,
  };
}

/**
 * The stand-in profiles: the demo list of the state; its read never answers in the loading state and is refused in
 * the error state, while the group panel always answers (the reference shows it so). Groups live in memory.
 */
export function createStubProfiles(dev: ScreenSelection): ProfilesService {
  let rows = listOf(dev.state);
  let groups = DEMO_GROUPS.groups.map((g) => ({ ...g }));
  let next = 1;
  const named = (name: string, except?: string) => {
    const trimmed = name.trim();
    if (!trimmed) return Promise.reject("NameEmpty");
    if (groups.some((g) => g.name === trimmed && g.id !== except))
      return Promise.reject("NameTaken");
    return Promise.resolve(trimmed);
  };
  const known = (id: string) =>
    groups.some((g) => g.id === id) ? null : Promise.reject("NotFound");
  return {
    list: () => {
      if (dev.state === "loading") return new Promise<ProfileRow[]>(() => undefined);
      if (dev.state === "error") return Promise.reject("Storage");
      return Promise.resolve(rows);
    },
    groups: () => Promise.resolve(counts(groups, dev.state === "empty")),
    createGroup: (name) =>
      named(name).then((trimmed) => {
        const id = `group-${next++}`;
        groups = [...groups, { id, name: trimmed, count: 0 }];
        return id;
      }),
    renameGroup: (id, name) =>
      known(id) ??
      named(name, id).then((trimmed) => {
        groups = groups.map((g) => (g.id === id ? { ...g, name: trimmed } : g));
        return null;
      }),
    deleteGroup: (id) => {
      const missing = known(id);
      if (missing) return missing;
      groups = groups.filter((g) => g.id !== id);
      rows = rows.map((row) => (row.groupId === id ? { ...row, groupId: null } : row));
      return Promise.resolve(null);
    },
  };
}
