import type { ProfilePage, ProxyState } from "../profiles-service";
import type { ProxiesService, ProxyCheckResult, ProxyDraft, ProxyRow } from "../proxies-service";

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
  proxies: StubProxy[] = DEMO.map((p) => ({ ...p }));
  private assigned = new Map<string, string | null>();
  checked: ProxyDraft | null = null;
  private next = 5;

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

  /** How many profiles point at the proxy (only those changed in the stand-in). */
  users(proxyId: string): number {
    return [...this.assigned.values()].filter((id) => id === proxyId).length;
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

/** The stand-in: every proxy works in 182 ms except the «not responding» one of the reference. */
export function createStubProxies(book: StubProxyBook): ProxiesService {
  return {
    list: () =>
      Promise.resolve(
        book.proxies.map(
          ({ id, scheme, host, port, state, replyMs }): ProxyRow => ({
            ...{ id, scheme, host, port, state, replyMs },
            profiles: book.users(id),
          }),
        ),
      ),
    checkNew: (draft) => {
      if (!draft.host.trim()) return Promise.reject("InvalidHost");
      if (draft.port < 1 || draft.port > 65535) return Promise.reject("InvalidPort");
      if (draft.password && !draft.login) return Promise.reject("InvalidLogin");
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
