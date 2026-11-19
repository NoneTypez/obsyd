import { cls } from "./cls";
import fieldStyles from "./Field.module.css";
import { Icon } from "./Icon";
import styles from "./SearchField.module.css";

/** The search box of a list toolbar: a magnifier, the hint as its placeholder and its accessible name. */
export function SearchField(props: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className={cls(styles.wrap)}>
      <Icon name="search" size="sm" className={styles.icon} />
      <input
        type="search"
        aria-label={props.label}
        placeholder={props.label}
        autoComplete="off"
        spellCheck={false}
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
        className={cls(fieldStyles.input, styles.input)}
      />
    </div>
  );
}
