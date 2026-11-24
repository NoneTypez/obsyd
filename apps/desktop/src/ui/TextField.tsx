import type { InputHTMLAttributes, Ref } from "react";
import { cls } from "./cls";
import { Field, fieldAria } from "./Field";
import styles from "./Field.module.css";

type NativeProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "id" | "className" | "type" | "aria-invalid" | "aria-describedby"
>;

export type TextFieldProps = NativeProps & {
  id: string;
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
  /** Monospace, for addresses, keys and numbers. */
  mono?: boolean;
  /** Marked invalid without an error row (a refusal the catalog has no words for yet: Q87). */
  invalid?: boolean;
  ref?: Ref<HTMLInputElement>;
};

/** A labelled single-line text field with an optional hint and error row. */
export function TextField({ id, label, hint, error, mono, invalid, ...native }: TextFieldProps) {
  const aria = fieldAria(id, hint, error);
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <div className={cls(styles.wrap)}>
        <input
          autoComplete="off"
          spellCheck={false}
          {...native}
          id={id}
          type="text"
          className={cls(styles.input, mono && styles.mono)}
          {...aria}
          aria-invalid={aria["aria-invalid"] ?? (invalid ? true : undefined)}
        />
      </div>
    </Field>
  );
}
