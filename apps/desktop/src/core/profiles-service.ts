import type {
  GroupRow,
  ProfileRow_Serialize,
  ProfilesOverview_Serialize,
  ProxyState,
  TaskProgress,
} from "./bindings";

/** One profile of the list as the core sends it (P01, ADR 0042): an exact value, the networks of its wallets. */
export type ProfileRow = ProfileRow_Serialize;
/** The profiles, the groups with their counts, the profiles without a group and all of them. */
export type ProfilesOverview = ProfilesOverview_Serialize;
export type { GroupRow, ProxyState, TaskProgress };

/**
 * The profiles of the vault and their groups (PR-01, PR-04). The list comes whole; the window filters by group,
 * searches and sorts it, and rounds the value only for the screen (`formatUsdRaw`). Deleting a group keeps its
 * profiles, without a group. A refused call rejects with a `ProfileError`.
 */
export interface ProfilesService {
  list: () => Promise<ProfilesOverview>;
  /** Returns the id of the new group; the name is trimmed by the core. */
  createGroup: (name: string) => Promise<string>;
  renameGroup: (id: string, name: string) => Promise<null>;
  deleteGroup: (id: string) => Promise<null>;
}
