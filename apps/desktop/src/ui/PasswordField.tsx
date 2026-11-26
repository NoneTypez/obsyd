import { type InputHTMLAttributes, useState } from "react";
import { useT } from "../core/i18n/I18nProvider";
import { Button } from "./Button";
import { cls } from "./cls";
import { Field, fieldAria } from "./Field";
import styles from "./Field.module.css";

type NativeProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "id" | "className" | "type" | "aria-invalid" | "aria-describedby"
>;

export type PasswordFieldProps = NativeProps & {
  id: string;
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
  mono?: boolean;
  /** Marked invalid without an error row (a refusal the catalog has no words for). */
  invalid?: boolean;
};

/** A field whose value is hidden until the person shows it with the button inside the field. */
export function PasswordField({
  id,
  label,
  hint,
  error,
  mono,
  invalid,
  ...native
}: PasswordFieldProps) {
  const { t } = useT();
  const [shown, setShown] = useState(false);

  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <div className={cls(styles.wrap)}>
        <input
          autoComplete="off"
          spellCheck={false}
          {...native}
          id={id}
          type={shown ? "text" : "password"}
          className={cls(styles.input, mono && styles.mono)}
          {...fieldAria(id, hint, error)}
          aria-invalid={error || invalid ? true : undefined}
        />
        <span className={cls(styles.toggle)}>
          <Button
            kind="ghost"
            iconOnly
            icon={shown ? "eye-off" : "eye"}
            aria-label={t(shown ? "common.field.hide" : "common.field.show")}
            aria-controls={id}
            aria-pressed={shown}
            onClick={() => setShown(!shown)}
          />
        </span>
      </div>
    </Field>
  );
}
