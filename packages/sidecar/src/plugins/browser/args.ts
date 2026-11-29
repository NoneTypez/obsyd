// The arguments of `ctx.browser` read and judged before the browser does anything (PL03, ADR 0093). A selector is CSS
// of the page's main frame only — no chain to another engine (`>>`), no engine prefix of Playwright's own — a URL is
// https to a host of the manifest, a text and a wait have bounds, and an account is named by a service of the SDK.
// Every breach is a refusal with a code, never a message with the value.
import { hostAllowed } from "../host/http-request.ts";
import { fieldsOf, refuse } from "../host/refusal.ts";

export const MAX_SELECTOR = 512;
export const MAX_TEXT = 4 * 1024;
const MAX_URL = 8 * 1024;
export const DEFAULT_WAIT_MS = 30_000;
export const MAX_WAIT_MS = 60_000;
export const MAX_PLAY_SECONDS = 600;
const SERVICES = ["twitter", "discord", "telegram", "github", "email", "phone", "other"];
const MAX_LOGIN = 256;
const ENGINE = /^\s*[a-z_:-]+=/i;

export type Field = "login" | "password";

export interface AccountFill {
  readonly selector: string;
  readonly service: string;
  readonly field: Field;
  readonly login: string | null;
}

/** The fields of a call; unknown fields are a refusal. */
export function argsOf(params: unknown, names: readonly string[]): Record<string, unknown> {
  const fields = fieldsOf(params);
  if (Object.keys(fields).some((name) => !names.includes(name))) refuse("invalid");
  return fields;
}

export function pageOf(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) refuse("invalid");
  return value as number;
}

export function selectorOf(value: unknown): string {
  const text = typeof value === "string" ? value : "";
  const bad = text.trim() === "" || text.length > MAX_SELECTOR;
  if (bad || text.includes(">>") || ENGINE.test(text)) refuse("invalid");
  return text;
}

export function textOf(value: unknown): string {
  if (typeof value !== "string" || value.length > MAX_TEXT) refuse("invalid");
  return value as string;
}

/** An https URL of a host of the manifest. */
export function urlOf(value: unknown, hosts: readonly string[]): URL {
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

export function waitOf(value: unknown): number {
  if (value === undefined || value === null) return DEFAULT_WAIT_MS;
  const whole = typeof value === "number" && Number.isInteger(value);
  if (!whole || value < 1 || value > MAX_WAIT_MS) refuse("invalid");
  return value as number;
}

/** Seconds of play: 1 to 600, and they must end before the run's deadline. */
export function secondsOf(value: unknown, deadlineMs: number, now = Date.now()): number {
  const ok = typeof value === "number" && Number.isFinite(value);
  if (!ok || value < 1 || value > MAX_PLAY_SECONDS) refuse("invalid");
  if (now + (value as number) * 1000 > deadlineMs) refuse("invalid");
  return value as number;
}

export function accountFillOf(params: unknown): AccountFill & { readonly page: number } {
  const fields = argsOf(params, ["page", "selector", "account", "field", "login"]);
  const { account, field, login } = fields;
  const loginOk = login === undefined || (typeof login === "string" && login.length <= MAX_LOGIN);
  const known = typeof account === "string" && SERVICES.includes(account);
  if (!known || !loginOk || (field !== "login" && field !== "password")) refuse("invalid");
  return {
    page: pageOf(fields.page),
    selector: selectorOf(fields.selector),
    service: account as string,
    field: field as Field,
    login: (login as string | undefined) ?? null,
  };
}
