import type {
  ProxyCheckResult_Serialize,
  ProxyDraft_Deserialize,
  ProxyEdit_Deserialize,
  ProxyError,
  ProxyForm_Serialize,
  ProxyRow_Serialize,
} from "./bindings";

/** A proxy of the list as the core sends it (P05, ADR 0072): no login, no password; its last check. */
export type ProxyRow = ProxyRow_Serialize;
/** «New proxy» as typed: the password goes into the core once, here, and never comes back. */
export type ProxyDraft = ProxyDraft_Deserialize;
/** A check: it worked (with the time of the reply) or it did not, whatever the reason. */
export type ProxyCheckResult = ProxyCheckResult_Serialize;
/** «Edit proxy» as typed (S03, ADR 0099): `password` `null` keeps the stored one, `""` drops it, text replaces it. */
export type ProxyEdit = ProxyEdit_Deserialize;
/** What «Edit proxy» opens with: the stored fields and login, and only whether a password is kept. */
export type ProxyForm = ProxyForm_Serialize;
export type { ProxyError };

/**
 * The proxies of profiles (PR-09, P05, ADR 0072). The core checks a proxy through the sidecar, which gets the
 * password for that one check; a new proxy is stored only after a working check («Check and save», then «Save
 * proxy»), with its password in the vault. A refused call rejects with a `ProxyError`; a proxy that does not answer
 * is not a refusal but `{ ok: false }`.
 */
export interface ProxiesService {
  /** Every proxy in the order it was added, with its last check. */
  list: () => Promise<ProxyRow[]>;
  /** Checks a proxy that is not stored; a working one waits in the core for `saveChecked`. */
  checkNew: (draft: ProxyDraft) => Promise<ProxyCheckResult>;
  /** Stores the proxy of the last working check and points the profile at it (none for `null`); returns its id. */
  saveChecked: (profileId: string | null) => Promise<string>;
  /** Drops the checked proxy and its password («Cancel», a changed field). */
  forgetChecked: () => Promise<null>;
  /** Checks a stored proxy again; the result stays with it. */
  check: (proxyId: string) => Promise<ProxyCheckResult>;
  /** Points the profile at a proxy, or at none for `null`. */
  assign: (profileId: string, proxyId: string | null) => Promise<null>;
  /** The form of a stored proxy for «Edit proxy» (S03). */
  form: (proxyId: string) => Promise<ProxyForm>;
  /** Checks an edited proxy; a working edit waits in the core for `saveEdit`. */
  checkEdit: (edit: ProxyEdit) => Promise<ProxyCheckResult>;
  /** Stores the edit of the last working check. */
  saveEdit: () => Promise<null>;
  /** Deletes a proxy and its password; its profiles go without one. Refused (`InActiveRun`) while one is in a run. */
  remove: (proxyId: string) => Promise<null>;
}
