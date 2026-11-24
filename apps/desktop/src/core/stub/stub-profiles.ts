import type {
  GroupRow,
  ProfileGroups,
  ProfilePage,
  ProfileRow,
  ProfilesService,
} from "../profiles-service";
import type { ScreenSelection } from "./dev-params";
import { demoProfilePage } from "./profile-page-demo";
import { DEMO_GROUPS, demoProfiles } from "./profiles-demo";
import { createStubProfileChanges, type StubProfilesState } from "./stub-profiles-manage";

/** The dialogs of P02 the reference opens over the profiles screen from `overlay=`. */
export const PROFILE_OVERLAYS = [
  "profile-new",
  "profile-new-error",
  "group-new",
  "group-menu",
  "group-rename",
  "group-delete",
  "move",
  "delete-many",
] as const;
export type ProfilesOverlay = (typeof PROFILE_OVERLAYS)[number];

function overlayOf(overlay: string | undefined): ProfilesOverlay | undefined {
  return PROFILE_OVERLAYS.find((known) => known === overlay);
}

/** How the profiles screen opens in a reference state: the group, the selected rows and the sort. */
export interface ProfilesPreset {
  /** `all`, a group id or `none` (no group). */
  group: string;
  /** The rows that start selected: the first three of the shown order. */
  selected: string[];
  /** A column the reference sorts by, instead of the default (value, descending). */
  sort?: { id: string; desc: boolean };
  /** A dialog or menu of P02 open over the screen; group dialogs act on `group`. */
  overlay?: ProfilesOverlay;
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
  const group = dev.state === "group-empty" ? "cold" : (dev.extra.group ?? "all");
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
  const overlay = overlayOf(dev.overlay);
  if (overlay) preset.overlay = overlay;
  return preset;
}

function listOf(state: string | undefined): ProfileRow[] {
  if (state === "empty") return [];
  if (state === "long" || state === "many") return demoProfiles(state);
  return demoProfiles("normal");
}

function counts(state: StubProfilesState, empty: boolean): ProfileGroups {
  const zero = (g: GroupRow) => ({ ...g, count: 0 });
  return {
    groups: empty ? state.groups.map(zero) : state.groups.map((g) => ({ ...g })),
    ungrouped: empty ? 0 : state.ungrouped,
    total: empty ? 0 : state.total,
  };
}

/** The read of a profile page: a demo profile of the list, never answering while loading, refused in error. */
function pageReader(dev: ScreenSelection, state: StubProfilesState) {
  const notes = new Map<string, string>();
  const onPage = dev.screen === "profile";
  return {
    page: (id: string): Promise<ProfilePage> => {
      if (onPage && dev.state === "loading") return new Promise<ProfilePage>(() => undefined);
      if (onPage && dev.state === "error") return Promise.reject("Storage");
      if (!state.rows.some((row) => row.id === id)) return Promise.reject("NotFound");
      const page = demoProfilePage(onPage ? dev.state : "normal");
      return Promise.resolve({ ...page, notes: notes.get(id) ?? page.notes });
    },
    saveNotes: (id: string, text: string): Promise<null> => {
      if (!state.rows.some((row) => row.id === id)) return Promise.reject("NotFound");
      notes.set(id, text);
      return Promise.resolve(null);
    },
  };
}

/**
 * The stand-in profiles: the demo list of the state; its read never answers in the loading state and is refused in
 * the error state, while the group panel always answers (the reference shows it so). On the page of a profile
 * (P03) the list always answers, so the summary stands, and the tabs follow the state. Groups, notes and changes
 * live in memory; the counts belong to the demo vault of 52 profiles and follow every change.
 */
export function createStubProfiles(dev: ScreenSelection): ProfilesService {
  const onList = dev.screen !== "profile";
  // The page of a profile reads the reference list (the long one for the long name).
  const listState = onList ? dev.state : dev.state === "long" ? "long" : "normal";
  const state: StubProfilesState = {
    rows: listOf(listState),
    groups: DEMO_GROUPS.groups.map((g) => ({ ...g })),
    ungrouped: DEMO_GROUPS.ungrouped,
    total: DEMO_GROUPS.total,
  };
  return {
    list: () => {
      if (onList && dev.state === "loading") return new Promise<ProfileRow[]>(() => undefined);
      if (onList && dev.state === "error") return Promise.reject("Storage");
      return Promise.resolve(state.rows);
    },
    groups: () => Promise.resolve(counts(state, onList && dev.state === "empty")),
    ...createStubProfileChanges(state),
    ...pageReader(dev, state),
  };
}
