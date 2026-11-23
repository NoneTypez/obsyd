import * as Context from "@radix-ui/react-context-menu";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import type { ReactNode } from "react";
import { cls } from "./cls";
import styles from "./Floating.module.css";
import { MenuEntries, type MenuEntry, type MenuParts } from "./MenuEntries";
import { useFloatingGaps, useKeepInWindow } from "./placement";

export type { MenuEntry, MenuHead, MenuItemData } from "./MenuEntries";

interface DropdownProps {
  trigger: ReactNode;
  items: MenuEntry[];
  align?: "start" | "end";
  /** Above the button (the selection bar at the bottom of a card) instead of below it. */
  side?: "top" | "bottom";
  defaultOpen?: boolean;
  /** Called when the menu opens or closes (a table row selects itself when its menu opens). */
  onOpenChange?: (open: boolean) => void;
}

/**
 * A menu that opens from a button («⋯»): below it, aligned to its end by default, inside the window. With no items
 * (a page draws its «⋯» before the task that fills it) only the button is drawn and nothing opens.
 */
export function DropdownMenu(props: DropdownProps) {
  const { gap, edge } = useFloatingGaps();
  const keepInWindow = useKeepInWindow(edge);
  if (props.items.length === 0) return <>{props.trigger}</>;
  return (
    <Dropdown.Root
      {...(props.defaultOpen ? { defaultOpen: true } : {})}
      {...(props.onOpenChange ? { onOpenChange: props.onOpenChange } : {})}
      modal={false}
    >
      <Dropdown.Trigger asChild>{props.trigger}</Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content
          ref={keepInWindow}
          className={cls(styles.surface, styles.menu)}
          side={props.side ?? "bottom"}
          align={props.align ?? "end"}
          sideOffset={gap}
          avoidCollisions={false}
        >
          <MenuEntries parts={Dropdown} entries={props.items} />
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}

/** The same items on a right click, the Menu key or Shift+F10 over `children`; none, no menu. */
export function ContextMenu(props: {
  items: MenuEntry[];
  children: ReactNode;
  onOpenChange?: (open: boolean) => void;
}) {
  const { edge } = useFloatingGaps();
  // The context menu parts have the same shape as the dropdown ones.
  const parts = Context as unknown as MenuParts;
  if (props.items.length === 0) return <>{props.children}</>;
  return (
    <Context.Root
      {...(props.onOpenChange ? { onOpenChange: props.onOpenChange } : {})}
      modal={false}
    >
      <Context.Trigger asChild>{props.children}</Context.Trigger>
      <Context.Portal>
        <Context.Content className={cls(styles.surface, styles.menu)} collisionPadding={edge}>
          <MenuEntries parts={parts} entries={props.items} />
        </Context.Content>
      </Context.Portal>
    </Context.Root>
  );
}
