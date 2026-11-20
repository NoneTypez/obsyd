import * as Dropdown from "@radix-ui/react-dropdown-menu";
import type { ReactNode } from "react";
import { cls } from "./cls";
import styles from "./Floating.module.css";
import { Icon } from "./Icon";
import { useFloatingGaps, useKeepInWindow } from "./placement";

export interface FilterOption {
  value: string;
  label: string;
  /** A logo or an icon before the label. */
  lead: ReactNode;
}

interface FilterMenuProps {
  /** The button that opens the menu; it shows the current choice. */
  trigger: ReactNode;
  value: string;
  options: FilterOption[];
  onChange: (value: string) => void;
  defaultOpen?: boolean;
}

/**
 * A filter of a list (prototype `net-filter`): a small button and a menu below its start, one choice checked in
 * the accent colour. The menu is a radio group, so a screen reader hears which choice is on.
 */
export function FilterMenu(props: FilterMenuProps) {
  const { gap, edge } = useFloatingGaps();
  const keepInWindow = useKeepInWindow(edge);
  return (
    <Dropdown.Root {...(props.defaultOpen ? { defaultOpen: true } : {})} modal={false}>
      <Dropdown.Trigger asChild>{props.trigger}</Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content
          ref={keepInWindow}
          className={cls(styles.surface, styles.menu)}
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
                className={cls(styles.item)}
              >
                {option.lead}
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
