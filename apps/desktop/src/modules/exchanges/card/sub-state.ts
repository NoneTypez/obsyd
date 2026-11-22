import type { ReplaceKeysRequest, SubaccountRequest } from "../../../core/exchanges-service";
import { type Refusal, refusalOf } from "../connect-state";

/** «Add subaccount keys» or «Change keys» of one account (E03). */
export type SubMode = "add" | "keys";

/** What the person typed. The secret and the passphrase live here only while the dialog is open. */
export interface SubForm {
  label: string;
  uid: string;
  apiKey: string;
  apiSecret: string;
  passphrase: string;
}

export const EMPTY_SUB: SubForm = { label: "", uid: "", apiKey: "", apiSecret: "", passphrase: "" };

const filled = (text: string) => text.trim() !== "";

/** «Check key» needs the keys (and the passphrase where the exchange has one); a new sub-account also needs its
 * label and UID. */
export function canSend(mode: SubMode, form: SubForm, needsPassphrase: boolean): boolean {
  const keys = filled(form.apiKey) && filled(form.apiSecret);
  const pass = !needsPassphrase || filled(form.passphrase);
  const names = mode === "keys" || (filled(form.label) && filled(form.uid));
  return keys && pass && names;
}

export function subRequest(
  exchange: string,
  form: SubForm,
  needsPassphrase: boolean,
): SubaccountRequest {
  return {
    exchange,
    label: form.label,
    uid: form.uid,
    apiKey: form.apiKey,
    apiSecret: form.apiSecret,
    passphrase: needsPassphrase ? form.passphrase : null,
  };
}

export function keysRequest(
  id: string,
  form: SubForm,
  needsPassphrase: boolean,
): ReplaceKeysRequest {
  return {
    id,
    apiKey: form.apiKey,
    apiSecret: form.apiSecret,
    passphrase: needsPassphrase ? form.passphrase : null,
  };
}

/** The refusals of E02 (Q74); a UID already used on the exchange reads like a repeated key (Q75). */
export function subRefusal(error: unknown): Refusal {
  return error === "UidTaken" ? { title: "ex.conn.error.title" } : refusalOf(error);
}
