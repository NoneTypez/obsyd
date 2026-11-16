import { cls } from "./cls";
import { Field, fieldAria } from "./Field";
import styles from "./Field.module.css";
import { Icon } from "./Icon";

interface SelectProps {
  id: string;
  label: string;
  /** The text of the chosen option. */
  value: string;
  /** Called to open the menu; the menu itself is part of the menu task (C04). */
  onClick: () => void;
  expanded?: boolean;
  disabled?: boolean;
  hint?: string | undefined;
  error?: string | undefined;
}

/** The button that opens a choice menu: the label, the chosen value and a chevron. */
export function Select({
  id,
  label,
  value,
  onClick,
  expanded = false,
  disabled,
  hint,
  error,
}: SelectProps) {
  return (
    <Field id={id} label={label} hint={hint} error={error} labelAs="text">
      <button
        type="button"
        id={id}
        className={cls(styles.input, styles.select)}
        aria-haspopup="menu"
        aria-expanded={expanded}
        aria-labelledby={`${id}-label ${id}`}
        disabled={disabled}
        onClick={onClick}
        {...fieldAria(id, hint, error)}
      >
        <span>{value}</span>
        <Icon name="chevron-down" size="sm" />
      </button>
    </Field>
  );
}
