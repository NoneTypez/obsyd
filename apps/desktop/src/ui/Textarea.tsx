import type { TextareaHTMLAttributes } from "react";
import { cls } from "./cls";
import { Field, fieldAria } from "./Field";
import styles from "./Field.module.css";

type NativeProps = Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  "id" | "className" | "aria-invalid" | "aria-describedby"
>;

export type TextareaProps = NativeProps & {
  id: string;
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
};

/** A labelled multi-line field. */
export function Textarea({ id, label, hint, error, ...native }: TextareaProps) {
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <textarea
        {...native}
        id={id}
        className={cls(styles.input, styles.area)}
        {...fieldAria(id, hint, error)}
      />
    </Field>
  );
}
