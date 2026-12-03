import type { ProfilePage, ProxyState } from "../profiles-service";
import type {
  ProxiesService,
  ProxyCheckResult,
  ProxyDraft,
  ProxyEdit,
  ProxyRow,
} from "../proxies-service";
import type { DemoProxy } from "./settings-proxies-demo";

type ProxyInfo = NonNullable<ProfilePage["proxy"]>;

/** A proxy of the stand-in: what the list shows, its login and whether a password is stored. */
interface StubProxy {
  id: string;
  scheme: string;
  host: string;
  port: number;
  login: string | null;
  stored: boolean;
  state: ProxyState;
  replyMs: number | null;
}

// The proxies of the reference (prototype `data.js` `profileDetail.proxies`); the first is the demo profile's.
const DEMO: StubProxy[] = [
  ["p1", "socks5", "198.51.100.24", 1080, "ok", 182],
  ["p2", "socks5", "198.51.100.31", 1080, "ok", 240],
  ["p3", "http", "203.0.113.8", 8080, "fail", null],
  ["p4", "socks5", "203.0.113.52", 1080, "unchecked", null],
].map(([id, scheme, host, port, state, replyMs]) => ({
  id: id as string,
  scheme: scheme as string,
  host: host as string,
  port: port as number,
  login: "user14",
  stored: true,
  state: state as ProxyState,
  replyMs: replyMs as number | null,
}));

/** The reply time of the reference banner (`pr.px.result.ok`, 182 ms). */
const REPLY_MS = 182;
/** The proxy the reference draws «not responding»: a check through it fails in the stand-in. */
const SILENT_HOST = "203.0.113.8";

/** The proxies of the stand-in and the profiles pointed at them, shared by the `proxies` and `profiles` stubs. */
export class StubProxyBook {
  proxies: StubProxy[];
  private assigned = new Map<string, string | null>();
  /** The profile counts of the settings reference (prototype `proxyList` `used`), apart from the changed ones. */
  private counted = new Map<string, number>();
  checked: ProxyDraft | null = null;
  /** A working check of «Edit proxy» (S03), waiting for `saveEdit`. */
  edited: ProxyEdit | null = null;
  private next = 5;

  /** `demo`: the proxies of the settings reference (S03); none: the profile page's (P05). */
  constructor(demo?: DemoProxy[]) {
    this.proxies = demo
      ? demo.map(({ users, ...p }) => ({ ...p, login: `user${p.id.slice(2)}`, stored: true }))
      : DEMO.map((p) => ({ ...p }));
    for (const p of demo ?? []) this.counted.set(p.id, p.users);
  }

  find(id: string): StubProxy | undefined {
    return this.proxies.find((p) => p.id === id);
  }

  add(draft: ProxyDraft): string {
    const id = `p${this.next++}`;
    const login = draft.login ?? null;
    const stored = Boolean(draft.password);
    this.proxies.push({ id, ...draft, login, stored, state: "ok", replyMs: REPLY_MS });
    return id;
  }

  assign(profileId: string, proxyId: string | null) {
    this.assigned.set(profileId, proxyId);
  }

  /** How many profiles point at the proxy: the reference's count and those changed in the stand-in. */
  users(proxyId: string): number {
    const changed = [...this.assigned.values()].filter((id) => id === proxyId).length;
    return (this.counted.get(proxyId) ?? 0) + changed;
  }

  /** Stores a checked edit: the fields, and the password kept (`null`), dropped (`""`) or replaced. */
  update(edit: ProxyEdit) {
    const proxy = this.find(edit.proxyId);
    if (!proxy) return;
    const { scheme, host, port } = edit;
    const stored = edit.password === null ? proxy.stored : Boolean(edit.password);
    Object.assign(proxy, { scheme, host, port, login: edit.login ?? null, stored });
    Object.assign(proxy, { state: "ok", replyMs: REPLY_MS });
  }

  /** Deletes the proxy; its profiles go without one. */
  remove(proxyId: string) {
    this.proxies = this.proxies.filter((p) => p.id !== proxyId);
    this.counted.delete(proxyId);
    for (const [profile, id] of this.assigned) if (id === proxyId) this.assigned.set(profile, null);
  }

  /** The proxy of a profile changed in the stand-in, else `fallback` (the demo page's). */
  proxyOf(profileId: string, fallback: ProxyInfo | null): ProxyInfo | null {
    if (!this.assigned.has(profileId)) return fallback;
    const proxy = this.find(this.assigned.get(profileId) ?? "");
    if (!proxy) return null;
    const { id, scheme, host, port, login, stored, state, replyMs } = proxy;
    return { id, scheme, host, port, login, stored, state, replyMs };
  }

  /** The state of the list for a profile changed in the stand-in, else `fallback`. */
  stateOf(profileId: string, fallback: ProxyState): ProxyState {
    if (!this.assigned.has(profileId)) return fallback;
    return this.find(this.assigned.get(profileId) ?? "")?.state ?? "none";
  }
}

function checkOf(host: string): ProxyCheckResult {
  return host === SILENT_HOST ? { ok: false, replyMs: null } : { ok: true, replyMs: REPLY_MS };
}

/** The core's refusal of a draft before any check, or `undefined`. */
function refusalOf(draft: Pick<ProxyDraft, "host" | "port" | "login" | "password">) {
  if (!draft.host.trim()) return "InvalidHost";
  if (draft.port < 1 || draft.port > 65535) return "InvalidPort";
  if (draft.password && !draft.login) return "InvalidLogin";
  return undefined;
}

/** The list in a reference state of the settings' proxies tab (S03): loading, error, empty or the book. */
function listOf(book: StubProxyBook, state: string | undefined): Promise<ProxyRow[]> {
  if (state === "loading") return new Promise(() => undefined);
  if (state === "error") return Promise.reject("Storage");
  if (state === "empty") return Promise.resolve([]);
  const rows = book.proxies.map(({ id, scheme, host, port, state: checked, replyMs }) => ({
    ...{ id, scheme, host, port, state: checked, replyMs },
    profiles: book.users(id),
  }));
  return Promise.resolve(rows);
}

/** «Edit proxy» and «Delete» of the settings (S03). */
function editing(
  book: StubProxyBook,
): Pick<ProxiesService, "form" | "checkEdit" | "saveEdit" | "remove"> {
  return {
    form: (proxyId) => {
      const proxy = book.find(proxyId);
      if (!proxy) return Promise.reject("UnknownProxy");
      const { id, scheme, host, port, login, stored } = proxy;
      return Promise.resolve({ id, scheme, host, port, login, kept: stored });
    },
    checkEdit: (edit) => {
      if (!book.find(edit.proxyId)) return Promise.reject("UnknownProxy");
      const refusal = refusalOf({ ...edit, password: edit.password ?? null });
      if (refusal) return Promise.reject(refusal);
      const result = checkOf(edit.host);
      book.edited = result.ok ? edit : null;
      return Promise.resolve(result);
    },
    saveEdit: () => {
      const edit = book.edited;
      if (!edit) return Promise.reject("NothingChecked");
      book.edited = null;
      book.update(edit);
      return Promise.resolve(null);
    },
    remove: (proxyId) => {
      if (!book.find(proxyId)) return Promise.reject("UnknownProxy");
      book.remove(proxyId);
      return Promise.resolve(null);
    },
  };
}

/**
 * The stand-in: every proxy works in 182 ms except the «not responding» one of the reference. `state` is the
 * reference state of the settings' proxies tab (S03); the list obeys it.
 */
export function createStubProxies(book: StubProxyBook, state?: string): ProxiesService {
  return {
    list: () => listOf(book, state),
    checkNew: (draft) => {
      const refusal = refusalOf(draft);
      if (refusal) return Promise.reject(refusal);
      const result = checkOf(draft.host);
      book.checked = result.ok ? draft : null;
      return Promise.resolve(result);
    },
    saveChecked: (profileId) => {
      const draft = book.checked;
      if (!draft) return Promise.reject("NothingChecked");
      book.checked = null;
      const id = book.add(draft);
      if (profileId !== null) book.assign(profileId, id);
      return Promise.resolve(id);
    },
    forgetChecked: () => {
      book.checked = null;
      book.edited = null;
      return Promise.resolve(null);
    },
    check: (proxyId) => {
      const proxy = book.find(proxyId);
      if (!proxy) return Promise.reject("UnknownProxy");
      const result = checkOf(proxy.host);
      proxy.state = result.ok ? "ok" : "fail";
      proxy.replyMs = result.replyMs;
      return Promise.resolve(result);
    },
    assign: (profileId, proxyId) => {
      if (proxyId !== null && !book.find(proxyId)) return Promise.reject("UnknownProxy");
      book.assign(profileId, proxyId);
      return Promise.resolve(null);
    },
    ...editing(book),
  };
}

/** The fields and the result a reference state opens «New proxy» with (the shape of `ui/proxy` `ProxyStart`). */
export interface ProxyNewStart {
  fields: { scheme: string; host: string; port: string; login: string; password: string };
  phase:
    | { kind: "form" }
    | { kind: "checking" }
    | { kind: "ok"; replyMs: number }
    | { kind: "failed" };
}

// The fields of the reference dialog (prototype `screens/profiles.js` `proxyNew`).
const REFERENCE = {
  scheme: "socks5",
  host: "198.51.100.24",
  port: "1080",
  login: "user14",
  password: "harbor-lamp-42", // check:secrets-allow: the fictional password of the reference
};

/** «New proxy» as the reference opens it from `overlay=proxy-new|proxy-checking|proxy-check-ok|proxy-check-fail`. */
export function proxyNewStart(overlay: string | undefined): ProxyNewStart | undefined {
  const phases: Record<string, ProxyNewStart["phase"]> = {
    "proxy-new": { kind: "form" },
    "proxy-checking": { kind: "checking" },
    "proxy-check-ok": { kind: "ok", replyMs: REPLY_MS },
    "proxy-check-fail": { kind: "failed" },
  };
  const phase = overlay === undefined ? undefined : phases[overlay];
  return phase ? { fields: { ...REFERENCE }, phase } : undefined;
}
