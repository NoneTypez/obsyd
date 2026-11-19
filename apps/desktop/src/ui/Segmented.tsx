import { cls } from "./cls";
import styles from "./Segmented.module.css";

interface SegmentedProps<Value extends string> {
  /** The name of the group, e.g. "Owner". */
  label: string;
  value: Value;
  options: readonly { value: Value; label: string }[];
  onChange: (value: Value) => void;
}

/** A row of buttons of which one is pressed (a filter such as All / Pool / In profiles). */
export function Segmented<Value extends string>(props: SegmentedProps<Value>) {
  return (
    <div role="group" aria-label={props.label} className={cls(styles.seg)}>
      {props.options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === props.value}
          className={cls(styles.button)}
          onClick={() => props.onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
