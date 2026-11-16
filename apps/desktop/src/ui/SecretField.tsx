import { PasswordField, type PasswordFieldProps } from "./PasswordField";

/**
 * A field for a secret (a key, a token): hidden by default, monospace, never autofilled.
 * The value stays in the input; it is not copied into any attribute, log or storage here.
 */
export function SecretField(props: Omit<PasswordFieldProps, "mono">) {
  return <PasswordField {...props} mono />;
}
