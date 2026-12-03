import { useState } from "react";
import { canCreate } from "../../../core/password-rules";
import type { VaultService } from "../../../core/services";
import type { SecurityTyped } from "../../../core/stub/stub-settings";

/** Why the core refused: the current password, or anything else (said in one line). */
export type Refusal = "wrong" | "other" | null;

export const refusalOf = (error: unknown): Refusal =>
  error === "WrongPassword" ? "wrong" : "other";

/**
 * The state of «Change password»: the three fields, the core's refusal and the wait. Typing again clears the refusal;
 * the button opens when the new password keeps the sign-up rules and the repeat matches.
 */
export function usePasswordChange(
  vault: VaultService,
  typed: SecurityTyped,
  wrong: boolean,
  onDone: () => void,
) {
  const [values, setValues] = useState({
    current: typed.current,
    next: typed.next,
    repeat: typed.next,
  });
  const [refused, setRefused] = useState<Refusal>(wrong ? "wrong" : null);
  const [busy, setBusy] = useState(false);
  const edit = (name: keyof typeof values, value: string) => {
    setValues((before) => ({ ...before, [name]: value }));
    setRefused(null);
  };
  const submit = () => {
    setBusy(true);
    vault
      .changePassword(values.current, values.next)
      .then(onDone)
      .catch((error: unknown) => setRefused(refusalOf(error)))
      .finally(() => setBusy(false));
  };
  return { values, edit, refused, busy, submit, ready: canCreate(values.next, values.repeat) };
}
