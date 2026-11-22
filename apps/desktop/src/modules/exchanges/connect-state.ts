import type { ConnectRequest, KeyRights } from "../../core/exchanges-service";

/** What the person typed. The secret and the passphrase live here only while the dialog is open. */
export interface ConnectForm {
  label: string;
  apiKey: string;
  apiSecret: string;
  passphrase: string;
}

export const EMPTY_FORM: ConnectForm = { label: "", apiKey: "", apiSecret: "", passphrase: "" };

const filled = (text: string) => text.trim() !== "";

/** «Check key» needs a label, a key, a secret and, where the exchange has one, the passphrase. */
export function canCheck(form: ConnectForm, needsPassphrase: boolean): boolean {
  const base = filled(form.label) && filled(form.apiKey) && filled(form.apiSecret);
  return base && (!needsPassphrase || filled(form.passphrase));
}

/** The request of the core; it trims what it stores. */
export function requestOf(
  exchange: string,
  form: ConnectForm,
  needsPassphrase: boolean,
): ConnectRequest {
  return {
    exchange,
    label: form.label,
    apiKey: form.apiKey,
    apiSecret: form.apiSecret,
    passphrase: needsPassphrase ? form.passphrase : null,
  };
}

/** «Rights found: N»: the rights the exchange reported, allowed or not (Gate and HTX report read only). */
export function rightsFound(rights: KeyRights): number {
  return 1 + (rights.spot === null ? 0 : 1) + (rights.withdraw === null ? 0 : 1);
}

export type RightName = "read" | "trade" | "withdraw";

/** A pill of the result: an allowed right, or one the exchange does not report (`known: false`, Q74). */
export interface RightPill {
  right: RightName;
  known: boolean;
}

export function rightPills(rights: KeyRights): RightPill[] {
  const pills: RightPill[] = rights.read ? [{ right: "read", known: true }] : [];
  const add = (right: RightName, value: boolean | null) => {
    if (value !== false) pills.push({ right, known: value === true });
  };
  add("trade", rights.spot);
  add("withdraw", rights.withdraw);
  return pills;
}

/** Catalog keys of a refusal: a title, a text or both (Q74). */
export interface Refusal {
  title?: string;
  text?: string;
}

const KEY_REJECTED: Refusal = { title: "ex.conn.error.title", text: "ex.conn.error.text" };

/** The refusals of the core in catalog words; anything unexpected reads as the local failure. */
export function refusalOf(error: unknown): Refusal {
  switch (error) {
    case "InvalidKey":
    case "NoPermission":
    case "Refused":
      return KEY_REJECTED;
    case "Unreachable":
      return { title: "st.chk.fail.title" };
    case "Duplicate":
      return { title: "ex.conn.error.title" };
    default:
      return { text: "wl.error.text" };
  }
}
