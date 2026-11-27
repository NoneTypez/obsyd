import { createContext, type ReactNode, useContext, useId, useState } from "react";
import styles from "./Choice.module.css";
import { cls } from "./cls";
import fieldStyles from "./Field.module.css";

interface GroupState {
  name: string;
  value: string | undefined;
  select: (value: string) => void;
}

const GroupContext = createContext<GroupState | undefined>(undefined);

interface RadioGroupProps {
  /** Radios share this name, which is what makes the arrow keys move between them. Required. */
  name: string;
  /** The question the options answer; it names the group for screen readers. Required. */
  label: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  /** Lay the options out in a row. */
  row?: boolean;
  /** The question stays for screen readers only: the dialog body already asks it (P02 «Move to group»). */
  labelHidden?: boolean;
  children: ReactNode;
}

/** A group of radio options: one is chosen at a time; Tab enters the group and the arrows move inside it. */
export function RadioGroup({
  name,
  label,
  value,
  defaultValue,
  onChange,
  row,
  labelHidden,
  children,
}: RadioGroupProps) {
  const labelId = useId();
  const [own, setOwn] = useState(defaultValue);
  const current = value ?? own;
  const select = (next: string) => {
    setOwn(next);
    onChange?.(next);
  };

  return (
    <GroupContext.Provider value={{ name, value: current, select }}>
      <div
        role="radiogroup"
        aria-labelledby={labelHidden ? undefined : labelId}
        aria-label={labelHidden ? label : undefined}
        className={cls(styles.group)}
      >
        {labelHidden ? null : (
          <span id={labelId} className={cls(fieldStyles.label)}>
            {label}
          </span>
        )}
        <div className={cls(styles.choices, row && styles.row)}>{children}</div>
      </div>
    </GroupContext.Provider>
  );
}

/**
 * One option of a RadioGroup; `aside` is a quiet word at the end of the row (a count); `mono` for an address;
 * `strong` for a name that heads its row (the projects of a new run, prototype `.rn__proj b`).
 */
export function Radio(props: {
  value: string;
  label: string;
  disabled?: boolean;
  aside?: ReactNode;
  mono?: boolean;
  strong?: boolean;
}) {
  const group = useContext(GroupContext);
  if (!group) throw new Error("a Radio must be inside a RadioGroup");
  return (
    <label className={cls(styles.choice)}>
      <input
        type="radio"
        name={group.name}
        value={props.value}
        checked={group.value === props.value}
        disabled={props.disabled}
        onChange={() => group.select(props.value)}
      />
      <span className={cls(styles.mark)} />
      {props.aside === undefined ? (
        <span className={cls(props.mono && styles.mono)}>{props.label}</span>
      ) : (
        <span className={cls(styles.text)}>
          <span className={cls(props.mono && styles.mono, props.strong && styles.strong)}>
            {props.label}
          </span>
          <span className={cls(styles.aside)}>{props.aside}</span>
        </span>
      )}
    </label>
  );
}
