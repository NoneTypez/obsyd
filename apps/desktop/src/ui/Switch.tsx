import { useState } from "react";
import { cls } from "./cls";
import styles from "./Switch.module.css";

interface SwitchProps {
  /** The word beside the track (the state, «Enabled»); it names the switch unless `name` is given. */
  label: string;
  /** The accessible name when it differs from the word («Disable bridge», PL04). */
  name?: string;
  checked?: boolean;
  defaultChecked?: boolean;
  onChange?: (checked: boolean) => void;
  disabled?: boolean;
}

/** An on/off switch: a button with role switch, so Space and Enter work and screen readers say on or off. */
export function Switch({
  label,
  name,
  checked,
  defaultChecked = false,
  onChange,
  disabled,
}: SwitchProps) {
  const [own, setOwn] = useState(defaultChecked);
  const on = checked ?? own;
  const toggle = () => {
    setOwn(!on);
    onChange?.(!on);
  };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={name}
      disabled={disabled}
      className={cls(styles.switch)}
      onClick={toggle}
    >
      <span className={cls(styles.track)}>
        <span className={cls(styles.thumb)} />
      </span>
      <span className={cls(styles.text)}>{label}</span>
    </button>
  );
}
