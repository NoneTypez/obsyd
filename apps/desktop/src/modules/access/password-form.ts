import { useState } from "react";
import { canCreate, passwordRules } from "../../core/password-rules";
import type { AccessPreset } from "../../core/stub/access-presets";

/**
 * The state of the master password form. An error shows only after the person left the field (or the core
 * refused), and goes away with the next change.
 */
export function usePasswordForm(preset: AccessPreset | undefined) {
  const [password, setPasswordValue] = useState(preset?.password ?? "");
  const [repeat, setRepeatValue] = useState(preset?.repeat ?? "");
  const [left, setLeft] = useState({
    first: preset?.touched ?? false,
    repeat: preset?.touched ?? false,
  });
  const [loading, setLoading] = useState(preset?.loading ?? false);
  const [refusedShort, setRefusedShort] = useState(false);
  const rules = passwordRules(password);
  return {
    password,
    repeat,
    loading,
    ready: canCreate(password, repeat),
    tooShort: (left.first && password !== "" && !rules.length) || refusedShort,
    mismatch: left.repeat && repeat !== "" && repeat !== password,
    setPassword: (value: string) => {
      setPasswordValue(value);
      setRefusedShort(false);
    },
    setRepeat: setRepeatValue,
    leaveFirst: () => setLeft((was) => ({ ...was, first: true })),
    leaveRepeat: () => setLeft((was) => ({ ...was, repeat: true })),
    start: () => setLoading(true),
    refused: (error: unknown) => {
      setLoading(false);
      if (error === "PasswordTooShort") setRefusedShort(true);
    },
  };
}

export type PasswordForm = ReturnType<typeof usePasswordForm>;
