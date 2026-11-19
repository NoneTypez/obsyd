import { type ReactNode, useEffect, useRef } from "react";
import styles from "./Choice.module.css";
import { cls } from "./cls";
import { Icon } from "./Icon";

interface CheckboxBase {
  id: string;
  checked?: boolean;
  defaultChecked?: boolean;
  onChange?: (checked: boolean) => void;
  disabled?: boolean;
  /** Half-checked, for a "select all" while only some rows are selected; it is not a value, `checked` stays as it is. */
  indeterminate?: boolean;
  /** Drawn after the text, for example the lock of a secret column (C08). */
  extra?: ReactNode;
}

// With a text the label names the box; without one (a checkbox in a table header) the types demand an aria-label.
type LabeledCheckbox = CheckboxBase & { label: string; "aria-label"?: string };
type BareCheckbox = CheckboxBase & { label?: undefined; "aria-label": string };

export type CheckboxProps = LabeledCheckbox | BareCheckbox;

/** A checkbox: a hidden native input (keyboard and screen readers) and a drawn box. */
export function Checkbox(props: CheckboxProps) {
  const { id, checked, defaultChecked, onChange, disabled, label, indeterminate } = props;
  const input = useRef<HTMLInputElement>(null);
  // The half state exists only as a property of the native input, never as an attribute.
  useEffect(() => {
    if (input.current) input.current.indeterminate = indeterminate === true;
  }, [indeterminate]);
  const state = checked === undefined ? { defaultChecked } : { checked };
  return (
    <label className={cls(styles.check, label === undefined && styles.bare)}>
      <input
        ref={input}
        {...state}
        id={id}
        type="checkbox"
        disabled={disabled}
        aria-label={props["aria-label"]}
        onChange={(event) => onChange?.(event.target.checked)}
      />
      <span className={cls(styles.box)}>
        <Icon name={indeterminate ? "minus" : "check"} size="sm" />
      </span>
      {label === undefined ? null : <span>{label}</span>}
      {props.extra}
    </label>
  );
}
