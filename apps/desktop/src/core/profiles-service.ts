import type {
  AccountChange_Deserialize,
  GroupRow,
  NewAccountRequest_Deserialize,
  NewProfileRequest_Deserialize,
  ProfileDeletion,
  ProfileEdit_Deserialize,
  ProfileGroups,
  ProfilePage_Serialize,
  ProfileRow_Serialize,
  ProxyState,
  RevealedKey,
  TaskProgress,
} from "./bindings";

/** One profile of the list as the core sends it (P01, ADR 0042): an exact value, the networks of its wallets. */
export type ProfileRow = ProfileRow_Serialize;
/** «New profile» (P02): a name (trimmed by the core), a group or none, a note. The proxy comes with P05. */
export type NewProfile = NewProfileRequest_Deserialize;
/** Everything the tabs of one profile show (P03, ADR 0070): no secret, only whether one is stored. */
export type ProfilePage = ProfilePage_Serialize;
/** «Edit profile» (P04): name (trimmed by the core), group or none, note. The proxy is changed with P05. */
export type ProfileEdit = ProfileEdit_Deserialize;
/** «Add account» (P04): the service as stored (`twitter`… `other`), the login and the password or token, if any. */
export type NewAccount = NewAccountRequest_Deserialize;
/** «Edit account» (P04): `secret` `null` keeps the stored one. */
export type AccountChange = AccountChange_Deserialize;
export type { GroupRow, ProfileDeletion, ProfileGroups, ProxyState, RevealedKey, TaskProgress };

/**
 * The profiles of the vault and their groups (PR-01, PR-04). The group counts are read apart from the list, so the
 * group panel stands while the list loads or fails. The list comes whole; the window filters by group,
 * searches and sorts it, and rounds the value only for the screen (`formatUsdRaw`). Deleting a group keeps its
 * profiles, without a group. Creating, moving and deleting profiles came with P02 (ADR 0069). A refused call rejects
 * with a `ProfileError`.
 */
export interface ProfilesService {
  list: () => Promise<ProfileRow[]>;
  /** The groups with their counts, the profiles without a group and all profiles. */
  groups: () => Promise<ProfileGroups>;
  /** Returns the id of the new group; the name is trimmed by the core. */
  createGroup: (name: string) => Promise<string>;
  renameGroup: (id: string, name: string) => Promise<null>;
  deleteGroup: (id: string) => Promise<null>;
  /** Returns the id of the new profile (P02). */
  create: (profile: NewProfile) => Promise<string>;
  /** The profiles go to one group, or to none for `null`: all or none of them. */
  move: (profileIds: string[], groupId: string | null) => Promise<null>;
  /** What deleting the profiles takes or moves, for the confirmation. */
  deletion: (profileIds: string[]) => Promise<ProfileDeletion>;
  /** Deletes the profiles, all or none: their wallets go to the pool, their accounts and secrets go. */
  remove: (profileIds: string[]) => Promise<null>;
  /** The tabs of one profile (P03); its summary is its row of `list`. */
  page: (profileId: string) => Promise<ProfilePage>;
  /** Replaces the notes of a profile; the log keeps their length only. */
  saveNotes: (profileId: string, notes: string) => Promise<null>;
  /** Saves name, group and note of a profile (P04). */
  update: (edit: ProfileEdit) => Promise<null>;
  /** Returns the id of the new account; its secret goes into the vault and never comes back here (P04). */
  addAccount: (account: NewAccount) => Promise<string>;
  updateAccount: (change: AccountChange) => Promise<null>;
  /** The account and its password or token go. */
  removeAccount: (accountId: string) => Promise<null>;
  /** The password or token after the master password again; `WrongPassword` for a wrong one (ADR 0071). */
  revealSecret: (accountId: string, password: string) => Promise<RevealedKey>;
  /** The core hides a shown secret after its time or on lock (`RevealExpired` with the same `id`). */
  onRevealExpired: (listener: (id: number) => void) => () => void;
}
