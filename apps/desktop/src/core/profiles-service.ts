import type {
  GroupRow,
  ProfileGroups,
  ProfileRow_Serialize,
  ProxyState,
  TaskProgress,
} from "./bindings";

/** One profile of the list as the core sends it (P01, ADR 0042): an exact value, the networks of its wallets. */
export type ProfileRow = ProfileRow_Serialize;
export type { GroupRow, ProfileGroups, ProxyState, TaskProgress };

/**
 * The profiles of the vault and their groups (PR-01, PR-04). The group counts are read apart from the list, so the
 * group panel stands while the list loads or fails. The list comes whole; the window filters by group,
 * searches and sorts it, and rounds the value only for the screen (`formatUsdRaw`). Deleting a group keeps its
 * profiles, without a group. A refused call rejects with a `ProfileError`.
 */
export interface ProfilesService {
  list: () => Promise<ProfileRow[]>;
  /** The groups with their counts, the profiles without a group and all profiles. */
  groups: () => Promise<ProfileGroups>;
  /** Returns the id of the new group; the name is trimmed by the core. */
  createGroup: (name: string) => Promise<string>;
  renameGroup: (id: string, name: string) => Promise<null>;
  deleteGroup: (id: string) => Promise<null>;
}
