import type { ProfilePage } from "../../../../core/profiles-service";

export type Account = ProfilePage["accounts"][number];

/** The services in the order of the reference select; the core stores `other`, the catalog says «misc». */
export const SERVICES = [
  "twitter",
  "discord",
  "telegram",
  "github",
  "email",
  "phone",
  "other",
] as const;

/** What the secret field of «Edit account» shows while the stored secret is kept: dots, never the secret. */
export const KEPT_MASK = "••••••••••";

export interface AccountFields {
  kind: string;
  login: string;
  /** A new password or token typed in this dialog. */
  secret: string;
  /** The stored secret stays (an edit that has not touched the field). */
  kept: boolean;
}

export function startFields(account: Account | undefined): AccountFields {
  if (!account) return { kind: "twitter", login: "", secret: "", kept: false };
  return { kind: account.kind, login: account.login, secret: "", kept: account.stored };
}

/** The secret to send: `null` keeps the stored one (or stores none); a typed one replaces it. */
export function secretOf(fields: AccountFields): string | null {
  return fields.kept || !fields.secret ? null : fields.secret;
}

/** Refusals of the core that mark the login field (no catalog words for them yet: Q89). */
export function isLoginRefusal(error: unknown): boolean {
  return error === "LoginEmpty" || error === "AccountTaken";
}
