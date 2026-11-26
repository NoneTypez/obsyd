import type {
  AccountChange,
  NewAccount,
  ProfilePage,
  ProfilesService,
  RevealedKey,
} from "../profiles-service";
import type { ScreenSelection } from "./dev-params";
import { DEMO_PROFILE_ID, demoProfilePage } from "./profile-page-demo";
import type { StubProfilesState } from "./stub-profiles-manage";
import { type ProxyNewStart, proxyNewStart, type StubProxyBook } from "./stub-proxies";
import { STUB_PASSWORD } from "./stub-vault";

/** The dialogs of P04 the reference opens over the page of a profile from `overlay=`. */
export const PROFILE_PAGE_OVERLAYS = [
  "profile-edit",
  "delete-one",
  "account-add",
  "account-edit",
  "secret-reveal",
  "secret-shown",
  "proxy-pick",
  "proxy-new",
  "proxy-checking",
  "proxy-check-ok",
  "proxy-check-fail",
] as const;
export type ProfilePageOverlay = (typeof PROFILE_PAGE_OVERLAYS)[number];

/** How the page of a profile opens in a reference state: a dialog of P04 or P05, on the first account of the demo. */
export interface ProfilePagePreset {
  overlay: ProfilePageOverlay;
  accountId: string;
  /** «New proxy» (P05): the fields and the result of the reference. */
  proxyStart?: ProxyNewStart;
  /** `secret-shown`: revealed with the stub password and standing still at the seconds the reference draws. */
  shown?: { password: string; shownFor: number };
}

const FIRST_ACCOUNT = "acc1";
const SHOWN_FOR = 24;
const VISIBLE_MS = 20_000;
// The secret the reference shows for the first account (prototype `D.secretSample`).
const SAMPLE = "tw-9f2c-Lk83-qPz0-4mRt"; // check:secrets-allow: the fictional sample of the reference

export function profilePagePreset(dev: ScreenSelection): ProfilePagePreset | undefined {
  if (dev.screen !== "profile") return undefined;
  const overlay = PROFILE_PAGE_OVERLAYS.find((known) => known === dev.overlay);
  if (!overlay) return undefined;
  const preset: ProfilePagePreset = { overlay, accountId: FIRST_ACCOUNT };
  if (overlay === "secret-shown") preset.shown = { password: STUB_PASSWORD, shownFor: SHOWN_FOR };
  const proxyStart = proxyNewStart(overlay);
  if (proxyStart) preset.proxyStart = proxyStart;
  return preset;
}

type Account = ProfilePage["accounts"][number];
type PageParts = Pick<
  ProfilesService,
  | "page"
  | "saveNotes"
  | "update"
  | "addAccount"
  | "updateAccount"
  | "removeAccount"
  | "revealSecret"
  | "onRevealExpired"
>;

/** The accounts and secrets of the stand-in, per profile, started from the demo page on the first read. */
class Accounts {
  private lists = new Map<string, Account[]>();
  private secrets = new Map<string, string>([[FIRST_ACCOUNT, SAMPLE]]);
  private next = 1;
  private reveals = 1;

  /** `home`: the profile a demo account belongs to before any page was read (the reference card). */
  constructor(
    private readonly demo: () => ProfilePage,
    private readonly home: () => string | undefined,
  ) {}

  of(profileId: string): Account[] {
    let list = this.lists.get(profileId);
    if (!list) {
      list = this.demo().accounts.map((a) => ({ ...a }));
      this.lists.set(profileId, list);
    }
    return list;
  }

  owner(accountId: string): string | undefined {
    for (const [profileId, list] of this.lists) {
      if (list.some((a) => a.id === accountId)) return profileId;
    }
    const home = this.home();
    if (home === undefined || this.lists.has(home)) return undefined;
    return this.of(home).some((a) => a.id === accountId) ? home : undefined;
  }

  put(
    profileId: string,
    account: Omit<Account, "id" | "stored">,
    secret: string | null,
    id?: string,
  ) {
    const list = this.of(profileId);
    const taken = list.some(
      (a) => a.kind === account.kind && a.login === account.login && a.id !== id,
    );
    if (!account.login) return Promise.reject("LoginEmpty");
    if (taken) return Promise.reject("AccountTaken");
    const key = id ?? `new-acc-${this.next++}`;
    const old = list.find((a) => a.id === key);
    if (secret) this.secrets.set(key, secret);
    const row = { id: key, ...account, stored: Boolean(secret) || (old?.stored ?? false) };
    this.lists.set(profileId, old ? list.map((a) => (a.id === key ? row : a)) : [...list, row]);
    return Promise.resolve(key);
  }

  remove(accountId: string) {
    const owner = this.owner(accountId);
    if (owner === undefined) return Promise.reject("UnknownAccount");
    this.lists.set(
      owner,
      this.of(owner).filter((a) => a.id !== accountId),
    );
    this.secrets.delete(accountId);
    return Promise.resolve(null);
  }

  reveal(accountId: string, password: string): Promise<RevealedKey> {
    if (this.owner(accountId) === undefined) return Promise.reject("UnknownAccount");
    if (password !== STUB_PASSWORD) return Promise.reject("WrongPassword");
    const value = this.secrets.get(accountId) ?? `demo-${accountId}`;
    return Promise.resolve({ id: this.reveals++, value, hideAfterMs: VISIBLE_MS });
  }
}

/**
 * The page of a profile in the stand-in (P03, P04): a demo profile of the list, never answering while loading and
 * refused in error; notes, accounts and edits live in memory. The secret of an account is shown only for the stub
 * password; the first account shows the sample of the reference.
 */
export function createStubProfilePage(
  dev: ScreenSelection,
  state: StubProfilesState,
  proxies: StubProxyBook,
): PageParts {
  const onPage = dev.screen === "profile";
  const demo = () => demoProfilePage(onPage ? dev.state : "normal");
  const notes = new Map<string, string>();
  const known = (id: string) => state.rows.some((row) => row.id === id);
  const accounts = new Accounts(demo, () => (known(DEMO_PROFILE_ID) ? DEMO_PROFILE_ID : undefined));
  const fields = (a: NewAccount | AccountChange) => ({ kind: a.kind, login: a.login.trim() });
  return {
    page: (id) => {
      if (onPage && dev.state === "loading") return new Promise<ProfilePage>(() => undefined);
      if (onPage && dev.state === "error") return Promise.reject("Storage");
      if (!known(id)) return Promise.reject("NotFound");
      const page = demo();
      return Promise.resolve({
        ...page,
        accounts: accounts.of(id),
        proxy: proxies.proxyOf(id, page.proxy),
        notes: notes.get(id) ?? page.notes,
      });
    },
    saveNotes: (id, text) => {
      if (!known(id)) return Promise.reject("NotFound");
      notes.set(id, text);
      return Promise.resolve(null);
    },
    update: (edit) => {
      const name = edit.name.trim();
      if (!name) return Promise.reject("NameEmpty");
      if (!known(edit.profileId)) return Promise.reject("NotFound");
      const groupId = edit.groupId ?? null;
      const proxyId = edit.proxyId ?? null;
      if (proxyId !== null && !proxies.find(proxyId)) return Promise.reject("NotFound");
      proxies.assign(edit.profileId, proxyId);
      state.rows = state.rows.map((row) =>
        row.id === edit.profileId ? { ...row, name, groupId } : row,
      );
      notes.set(edit.profileId, edit.notes);
      return Promise.resolve(null);
    },
    addAccount: (account) => {
      if (!known(account.profileId)) return Promise.reject("NotFound");
      return accounts.put(account.profileId, fields(account), account.secret ?? null);
    },
    updateAccount: (change) => {
      const owner = accounts.owner(change.accountId);
      if (owner === undefined) return Promise.reject("UnknownAccount");
      const saved = accounts.put(owner, fields(change), change.secret ?? null, change.accountId);
      return saved.then(() => null);
    },
    removeAccount: (accountId) => accounts.remove(accountId),
    revealSecret: (accountId, password) => accounts.reveal(accountId, password),
    onRevealExpired: () => () => undefined,
  };
}
