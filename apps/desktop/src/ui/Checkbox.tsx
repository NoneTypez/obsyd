import styles from "./Choice.module.css";
import { cls } from "./cls";
import { Icon } from "./Icon";

interface CheckboxBase {
  id: string;
  checked?: boolean;
  defaultChecked?: boolean;
  onChange?: (checked: boolean) => void;
  disabled?: boolean;
}

// With a text the label names the box; without one (a checkbox in a table header) the types demand an aria-label.
type LabeledCheckbox = CheckboxBase & { label: string; "aria-label"?: string };
type BareCheckbox = CheckboxBase & { label?: undefined; "aria-label": string };

export type CheckboxProps = LabeledCheckbox | BareCheckbox;

/** A checkbox: a hidden native input (keyboard and screen readers) and a drawn box. */
export function Checkbox(props: CheckboxProps) {
  const { id, checked, defaultChecked, onChange, disabled, label } = props;
  const state = checked === undefined ? { defaultChecked } : { checked };
  return (
    <label className={cls(styles.check, label === undefined && styles.bare)}>
      <input
        {...state}
        id={id}
        type="checkbox"
        disabled={disabled}
        aria-label={props["aria-label"]}
        onChange={(event) => onChange?.(event.target.checked)}
      />
      <span className={cls(styles.box)}>
        <Icon name="check" size="sm" />
      </span>
      {label === undefined ? null : <span>{label}</span>}
    </label>
  );
}
