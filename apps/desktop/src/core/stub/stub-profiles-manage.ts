import type { GroupRow, ProfileRow, ProfilesService } from "../profiles-service";
import { demoSecrets } from "./profiles-demo";
import { StubProxyBook } from "./stub-proxies";

/** What the stub profiles keep in memory: the list and the counts of the group panel. */
export interface StubProfilesState {
  rows: ProfileRow[];
  groups: GroupRow[];
  ungrouped: number;
  total: number;
}

type Changes = Pick<
  ProfilesService,
  "createGroup" | "renameGroup" | "deleteGroup" | "create" | "move" | "deletion" | "remove"
>;

/** Moves one profile out of its group (or none) and into another, in the counts. */
function recount(
  state: StubProfilesState,
  from: string | null | undefined,
  to: string | null | undefined,
) {
  const shift = (id: string | null | undefined, by: number) => {
    if (id === undefined) return;
    if (id === null) state.ungrouped += by;
    else state.groups = state.groups.map((g) => (g.id === id ? { ...g, count: g.count + by } : g));
  };
  shift(from, -1);
  shift(to, 1);
}

const trimmedName = (name: string): Promise<string> =>
  name.trim() ? Promise.resolve(name.trim()) : Promise.reject("NameEmpty");

function named(state: StubProfilesState, name: string, except?: string): Promise<string> {
  const trimmed = name.trim();
  if (!trimmed) return Promise.reject("NameEmpty");
  if (state.groups.some((g) => g.name === trimmed && g.id !== except)) {
    return Promise.reject("NameTaken");
  }
  return Promise.resolve(trimmed);
}

const knownGroup = (state: StubProfilesState, id: string | null | undefined) =>
  id == null || state.groups.some((g) => g.id === id);

const knownRows = (state: StubProfilesState, ids: string[]) =>
  ids.every((id) => state.rows.some((row) => row.id === id));

function groupChanges(
  state: StubProfilesState,
): Pick<Changes, "createGroup" | "renameGroup" | "deleteGroup"> {
  let next = 1;
  return {
    createGroup: (name) =>
      named(state, name).then((trimmed) => {
        const id = `group-${next++}`;
        state.groups = [...state.groups, { id, name: trimmed, count: 0 }];
        return id;
      }),
    renameGroup: (id, name) => {
      if (!knownGroup(state, id)) return Promise.reject("NotFound");
      return named(state, name, id).then((trimmed) => {
        state.groups = state.groups.map((g) => (g.id === id ? { ...g, name: trimmed } : g));
        return null;
      });
    },
    deleteGroup: (id) => {
      const gone = state.groups.find((g) => g.id === id);
      if (!gone) return Promise.reject("NotFound");
      state.groups = state.groups.filter((g) => g.id !== id);
      state.ungrouped += gone.count;
      state.rows = state.rows.map((row) => (row.groupId === id ? { ...row, groupId: null } : row));
      return Promise.resolve(null);
    },
  };
}

function deletion(state: StubProfilesState, ids: string[]) {
  const sum = { profiles: ids.length, wallets: 0, accounts: 0, passwords: 0, tokens: 0 };
  state.rows.forEach((row, index) => {
    if (!ids.includes(row.id)) return;
    const [passwords, tokens] = demoSecrets(row.id, index);
    sum.wallets += row.chains.length;
    sum.passwords += passwords;
    sum.tokens += tokens;
    sum.accounts += passwords + tokens;
  });
  return sum;
}

/** The changes of the stand-in (P01 groups, P02 profiles): all or none, as the core does them. */
export function createStubProfileChanges(
  state: StubProfilesState,
  proxies: StubProxyBook = new StubProxyBook(),
): Changes {
  let next = 1;
  return {
    ...groupChanges(state),
    create: (profile) =>
      trimmedName(profile.name).then((name) => {
        if (!knownGroup(state, profile.groupId)) return Promise.reject("NotFound");
        const proxyId = profile.proxyId ?? null;
        if (proxyId !== null && !proxies.find(proxyId)) return Promise.reject("NotFound");
        const groupId = profile.groupId ?? null;
        const id = `new-${next++}`;
        if (proxyId !== null) proxies.assign(id, proxyId);
        const tasks = { done: 0, total: 0 };
        state.rows = [
          ...state.rows,
          { id, name, groupId, chains: [], walletIds: [], proxy: "none", usd: null, tasks },
        ];
        state.total += 1;
        recount(state, undefined, groupId);
        return id;
      }),
    move: (ids, groupId) => {
      if (!knownGroup(state, groupId) || !knownRows(state, ids)) return Promise.reject("NotFound");
      state.rows = state.rows.map((row) => {
        if (!ids.includes(row.id)) return row;
        recount(state, row.groupId, groupId);
        return { ...row, groupId };
      });
      return Promise.resolve(null);
    },
    deletion: (ids) => Promise.resolve(deletion(state, ids)),
    remove: (ids) => {
      if (!knownRows(state, ids)) return Promise.reject("NotFound");
      for (const row of state.rows) {
        if (ids.includes(row.id)) recount(state, row.groupId, undefined);
      }
      state.rows = state.rows.filter((row) => !ids.includes(row.id));
      state.total -= ids.length;
      return Promise.resolve(null);
    },
  };
}
