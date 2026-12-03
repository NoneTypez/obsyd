import type { ProxyDraft, ProxyEdit, ProxyForm } from "../../core/proxies-service";

/** The schemes the core checks (`commands/proxies/flow.rs`), in the order of the reference select. */
export const PROXY_SCHEMES = ["socks5", "http", "https"] as const;

/** The five fields of «New proxy» as typed. */
export interface ProxyFields {
  scheme: string;
  host: string;
  port: string;
  login: string;
  password: string;
  /** «Edit proxy» (S03): the stored password stays; the field shows dots and the core is asked to keep it. */
  kept?: boolean;
}

/** Dots in place of a kept password: the window never has it (the reference shows 14). */
export const KEPT_MASK = "•".repeat(14);

/** A field the core can refuse; its frame turns red. */
export type ProxyField = "host" | "port" | "login" | "password";

/**
 * Where the dialog stands: typing, the core checking, a working check (with its reply time) that «Save proxy» can
 * store, a proxy that did not answer, the core storing it, or a refusal of the core.
 */
export type ProxyPhase =
  | { kind: "form" }
  | { kind: "checking" }
  | { kind: "ok"; replyMs: number }
  | { kind: "failed" }
  | { kind: "saving" }
  | { kind: "refused"; error: unknown };

/** A reference state opens the dialog with its fields and its result. */
export interface ProxyStart {
  fields: ProxyFields;
  phase?: ProxyPhase;
}

export const EMPTY_PROXY: ProxyFields = {
  scheme: "socks5",
  host: "",
  port: "",
  login: "",
  password: "",
};

// The limits of the core: a host name of RFC 1035, login and password of one SOCKS5 length byte (RFC 1929).
const MAX_HOST = 253;
const MAX_CREDENTIAL = 255;
const PORT = /^\d{1,5}$/;
const BAD_HOST = /[\s/@]/;

const bytes = (text: string) => new TextEncoder().encode(text).length;

/** The draft the core takes, or `null` while the fields are outside its rules (the button stays off). */
export function draftOf(fields: ProxyFields): ProxyDraft | null {
  const scheme = PROXY_SCHEMES.find((s) => s === fields.scheme);
  const host = fields.host.trim();
  const port = PORT.test(fields.port.trim()) ? Number(fields.port.trim()) : 0;
  const login = fields.login.trim();
  const { password } = fields;
  if (!scheme || host === "" || host.length > MAX_HOST || BAD_HOST.test(host)) return null;
  if (port < 1 || port > 65535) return null;
  if (bytes(login) > MAX_CREDENTIAL || bytes(password) > MAX_CREDENTIAL) return null;
  if (password !== "" && login === "") return null;
  return { scheme, host, port, login: login || null, password: password || null };
}

/** The field a refusal of the core is about, or `null` for a refusal of another kind. */
export function fieldOf(error: unknown): ProxyField | null {
  switch (error) {
    case "InvalidHost":
      return "host";
    case "InvalidPort":
      return "port";
    case "InvalidLogin":
      return "login";
    case "InvalidPassword":
      return "password";
    default:
      return null;
  }
}

/** A proxy as the lists and selects name it: `scheme://host:port`. */
export function proxyLabel(proxy: { scheme: string; host: string; port: number }): string {
  return `${proxy.scheme}://${proxy.host}:${proxy.port}`;
}

/** «Edit proxy» opens with the stored fields; a kept password is dots, never the password. */
export function formFields(form: ProxyForm): ProxyFields {
  const { scheme, host, login, kept } = form;
  return { scheme, host, port: String(form.port), login: login ?? "", password: "", kept };
}

/** What the password field shows. */
export function shownPassword(fields: ProxyFields): string {
  return fields.kept ? KEPT_MASK : fields.password;
}

/** Typing into the password field: the dots of a kept one go, what was typed is the new password. */
export function typedPassword(value: string): Pick<ProxyFields, "password" | "kept"> {
  return { password: value.replaceAll("•", ""), kept: false };
}

/** The edit the core checks, or `null` outside its rules: `password` `null` keeps, `""` drops, text replaces. */
export function editOf(proxyId: string, fields: ProxyFields): ProxyEdit | null {
  // A kept password counts as one for the rules (it needs a login).
  const draft = draftOf({ ...fields, password: fields.kept ? KEPT_MASK : fields.password });
  if (draft === null) return null;
  return { ...draft, proxyId, password: fields.kept ? null : fields.password };
}
