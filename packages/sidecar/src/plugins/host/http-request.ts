// The request of `ctx.http.fetch` read and judged before anything leaves (PL02, ADR 0080 p. 8): https only, a host
// of the manifest only (`*.x.org` stands for its subdomains, not for `x.org`), a method of the SDK, headers the host
// does not own, a body of at most 512 KiB, a time-out of at most a minute. `auth` names an account of the target by its
// service (and login) whose token the host puts into `Authorization` (PL07); the plugin may not write that header
// itself then. Every breach is a refusal with a code, never a message with the value.
import { fieldsOf, refuse } from "./refusal.ts";

export const MAX_BODY_BYTES = 512 * 1024;
const MAX_URL = 8 * 1024;
const MAX_HEADERS = 64;
const MAX_TIMEOUT_MS = 60_000;
const DEFAULT_TIMEOUT_MS = 30_000;
const METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"] as const;
/** Headers of the connection itself: the host writes them. */
const OWN_HEADERS = new Set([
  "host",
  "connection",
  "content-length",
  "transfer-encoding",
  "proxy-authorization",
  "proxy-connection",
  "upgrade",
  "te",
  "trailer",
  "keep-alive",
  "expect",
]);
const TOKEN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
const SERVICES = ["twitter", "discord", "telegram", "github", "email", "phone", "other"];
const MAX_LOGIN = 256;
const HEADER_VALUE = /^[\t\x20-\x7e\x80-\xff]*$/;

export interface HttpCall {
  readonly url: URL;
  readonly host: string;
  readonly port: number;
  readonly method: (typeof METHODS)[number];
  readonly headers: Record<string, string>;
  readonly body: string | null;
  readonly timeoutMs: number;
  /** The account whose token goes into `Authorization`, or none. */
  readonly auth: HttpAuth | null;
}

export interface HttpAuth {
  readonly service: string;
  readonly login: string | null;
}

/** Whether `host` is one of `hosts`: the same name, or a subdomain of a `*.` entry. */
export function hostAllowed(host: string, hosts: readonly string[]): boolean {
  return hosts.some((entry) =>
    entry.startsWith("*.") ? host.endsWith(entry.slice(1)) : host === entry,
  );
}

function urlOf(value: unknown, hosts: readonly string[]): URL {
  if (typeof value !== "string" || value.length > MAX_URL) return refuse("invalid");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return refuse("invalid");
  }
  if (url.username !== "" || url.password !== "") refuse("invalid");
  if (url.protocol !== "https:" || !hostAllowed(url.hostname, hosts)) refuse("hostNotAllowed");
  return url;
}

function headersOf(value: unknown): Record<string, string> {
  if (value === undefined) return {};
  const entries = Object.entries(fieldsOf(value));
  if (entries.length > MAX_HEADERS) refuse("invalid");
  const headers: Record<string, string> = {};
  for (const [name, text] of entries) {
    const lower = name.toLowerCase();
    const valid = TOKEN.test(name) && typeof text === "string" && HEADER_VALUE.test(text);
    if (!valid || OWN_HEADERS.has(lower)) refuse("invalid");
    headers[lower] = text as string;
  }
  return headers;
}

function timeoutOf(value: unknown): number {
  if (value === undefined) return DEFAULT_TIMEOUT_MS;
  const ok = typeof value === "number" && Number.isInteger(value);
  if (!ok || value < 1 || value > MAX_TIMEOUT_MS) refuse("invalid");
  return value as number;
}

function bodyOf(value: unknown): string | null {
  if (value === undefined) return null;
  if (typeof value !== "string" || Buffer.byteLength(value) > MAX_BODY_BYTES) refuse("invalid");
  return value as string;
}

function authOf(value: unknown): HttpAuth | null {
  if (value === undefined) return null;
  const { account, login, ...rest } = fieldsOf(value);
  const loginOk = login === undefined || (typeof login === "string" && login.length <= MAX_LOGIN);
  const known = typeof account === "string" && SERVICES.includes(account);
  if (!known || !loginOk || Object.keys(rest).length > 0) refuse("invalid");
  return { service: account as string, login: (login as string | undefined) ?? null };
}

export function readHttpCall(raw: unknown, hosts: readonly string[]): HttpCall {
  const fields = fieldsOf(raw);
  const url = urlOf(fields.url, hosts);
  const auth = authOf(fields.auth);
  const headers = headersOf(fields.headers);
  if (auth !== null && "authorization" in headers) refuse("invalid");
  const method = fields.method ?? "GET";
  const known = METHODS.find((candidate) => candidate === method);
  if (known === undefined) return refuse("invalid");
  return {
    url,
    host: url.hostname,
    port: url.port === "" ? 443 : Number(url.port),
    method: known,
    headers,
    body: bodyOf(fields.body),
    timeoutMs: timeoutOf(fields.timeoutMs),
    auth,
  };
}
