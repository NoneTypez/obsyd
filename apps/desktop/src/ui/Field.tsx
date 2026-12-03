import type { ReactNode } from "react";
import { cls } from "./cls";
import styles from "./Field.module.css";
import { Icon } from "./Icon";

interface FieldAria {
  "aria-invalid": true | undefined;
  "aria-describedby": string | undefined;
}

/** The accessibility attributes of a control that sits in a Field: invalid, and described by hint and error. */
export function fieldAria(id: string, hint?: string, error?: string): FieldAria {
  const described = [hint ? `${id}-hint` : "", error ? `${id}-err` : ""].filter(Boolean).join(" ");
  return { "aria-invalid": error ? true : undefined, "aria-describedby": described || undefined };
}

interface FieldProps {
  id: string;
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
  /** "text" for a control that a <label> cannot name (a select button names itself with aria-labelledby). */
  labelAs?: "label" | "text";
  /** The row around names the control (a settings row): the control is named by `aria-label`, no label is drawn. */
  labelHidden?: boolean | undefined;
  children: ReactNode;
}

/** A label, a control, and under it the hint and the error row (an icon and words, never colour alone). */
export function Field({
  id,
  label,
  hint,
  error,
  labelAs = "label",
  labelHidden,
  children,
}: FieldProps) {
  return (
    <div className={cls(styles.field)}>
      {labelHidden ? null : labelAs === "label" ? (
        <label htmlFor={id} className={cls(styles.label)}>
          {label}
        </label>
      ) : (
        <span id={`${id}-label`} className={cls(styles.label)}>
          {label}
        </span>
      )}
      {children}
      {hint ? (
        <p id={`${id}-hint`} className={cls(styles.hint)}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-err`} className={cls(styles.error)}>
          <Icon name="alert" size="sm" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}
