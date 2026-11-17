/** The rules of the reference sign-up screen, the same as the core's `check_password_policy` (ADR 0024 item 6). */
export const MIN_PASSWORD_LENGTH = 12;
/** From this length a password that keeps the rules counts as strong (Q36). */
const STRONG_LENGTH = 16;

export interface PasswordRules {
  length: boolean;
  mix: boolean;
}

/** Characters, not UTF-16 units; letters and digits of any script (Rust `is_alphabetic` and `is_numeric`). */
export function passwordRules(password: string): PasswordRules {
  return {
    length: [...password].length >= MIN_PASSWORD_LENGTH,
    mix: /\p{Alphabetic}/u.test(password) && /\p{N}/u.test(password),
  };
}

export type Strength = 0 | 1 | 2 | 3;

/** 0 — nothing typed, 1 — weak (a rule fails), 2 — fair (rules hold), 3 — strong (rules hold, 16 or more). */
export function strengthOf(password: string): Strength {
  if (password === "") return 0;
  const rules = passwordRules(password);
  if (!(rules.length && rules.mix)) return 1;
  return [...password].length >= STRONG_LENGTH ? 3 : 2;
}

/** «Create vault» is open only when the rules hold and the repeat matches. */
export function canCreate(password: string, repeat: string): boolean {
  const rules = passwordRules(password);
  return rules.length && rules.mix && password === repeat;
}
