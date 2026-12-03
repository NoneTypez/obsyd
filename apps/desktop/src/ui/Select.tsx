import type { ButtonHTMLAttributes, Ref } from "react";
import { cls } from "./cls";
import { Field, fieldAria } from "./Field";
import styles from "./Field.module.css";
import { Icon } from "./Icon";

type NativeProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "id" | "value" | "className" | "type" | "children"
>;

export interface SelectProps extends NativeProps {
  id: string;
  label: string;
  /** The text of the chosen option. */
  value: string;
  expanded?: boolean;
  hint?: string | undefined;
  error?: string | undefined;
  /** No drawn label: the button is named by `aria-label` (a settings row names the choice). */
  labelHidden?: boolean | undefined;
  /** A menu (SelectMenu) attaches itself to the button through the ref and the native props. */
  ref?: Ref<HTMLButtonElement>;
}

/** The button that opens a choice menu: the label, the chosen value and a chevron (SelectMenu adds the menu). */
export function Select({
  id,
  label,
  value,
  expanded = false,
  hint,
  error,
  labelHidden,
  ...native
}: SelectProps) {
  return (
    <Field id={id} label={label} hint={hint} error={error} labelAs="text" labelHidden={labelHidden}>
      <button
        type="button"
        id={id}
        className={cls(styles.input, styles.select)}
        aria-haspopup="menu"
        aria-expanded={expanded}
        aria-labelledby={labelHidden ? undefined : `${id}-label ${id}`}
        aria-label={labelHidden ? label : undefined}
        {...fieldAria(id, hint, error)}
        {...native}
      >
        <span>{value}</span>
        <Icon name="chevron-down" size="sm" />
      </button>
    </Field>
  );
}
