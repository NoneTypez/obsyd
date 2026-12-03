import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { cls } from "./cls";
import styles from "./Floating.module.css";
import { Icon } from "./Icon";
import { useFloatingGaps, useKeepInWindow } from "./placement";
import { Select } from "./Select";

export interface SelectOption {
  value: string;
  label: string;
  /** Shown but not chosen yet (an option whose task has not come, Q57). */
  disabled?: boolean;
}

interface SelectMenuProps {
  id: string;
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  defaultOpen?: boolean;
  /** Off while the form waits for the core. */
  disabled?: boolean | undefined;
  /** A quiet line under the field. */
  hint?: string | undefined;
  /** The row names the choice: no drawn label (S04). */
  labelHidden?: boolean;
}

/** A choice field: the Select button and a menu as wide as it, the chosen option checked. */
export function SelectMenu(props: SelectMenuProps) {
  const { gap, edge } = useFloatingGaps();
  const keepInWindow = useKeepInWindow(edge);
  const chosen = props.options.find((option) => option.value === props.value);
  return (
    <Dropdown.Root {...(props.defaultOpen ? { defaultOpen: true } : {})} modal={false}>
      <Dropdown.Trigger asChild>
        <Select
          id={props.id}
          label={props.label}
          value={chosen?.label ?? ""}
          disabled={props.disabled}
          hint={props.hint}
          labelHidden={props.labelHidden}
        />
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content
          ref={keepInWindow}
          className={cls(styles.surface, styles.menu, styles.fill)}
          side="bottom"
          align="start"
          sideOffset={gap}
          avoidCollisions={false}
        >
          <Dropdown.RadioGroup value={props.value} onValueChange={props.onChange}>
            {props.options.map((option) => (
              <Dropdown.RadioItem
                key={option.value}
                value={option.value}
                disabled={option.disabled === true}
                className={cls(styles.item)}
              >
                <span>{option.label}</span>
                <Dropdown.ItemIndicator className={cls(styles.end)}>
                  <Icon name="check" size="sm" />
                </Dropdown.ItemIndicator>
              </Dropdown.RadioItem>
            ))}
          </Dropdown.RadioGroup>
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}
