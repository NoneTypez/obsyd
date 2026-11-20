import * as Context from "@radix-ui/react-context-menu";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import type { ReactNode } from "react";
import { cls } from "./cls";
import styles from "./Floating.module.css";
import { Icon, type IconName } from "./Icon";
import { useFloatingGaps, useKeepInWindow } from "./placement";

export interface MenuItemData {
  label: string;
  icon?: IconName;
  danger?: boolean;
  onSelect?: () => void;
  /** A submenu: Right opens it, Left closes it. */
  items?: MenuEntry[];
}

export type MenuEntry = MenuItemData | "separator";

// The dropdown and the context menu of Radix are built the same way; one renderer serves both, so the row
// button, the right click, the Menu key and Shift+F10 show the same content (05-Interactions).
type Parts = typeof Dropdown;

function Item(props: { parts: Parts; item: MenuItemData }) {
  const { parts: P, item } = props;
  const inner = (
    <>
      {item.icon ? <Icon name={item.icon} size="sm" /> : null}
      <span>{item.label}</span>
    </>
  );
  if (!item.items) {
    return (
      <P.Item
        className={cls(styles.item)}
        data-danger={item.danger ? "" : undefined}
        onSelect={item.onSelect}
      >
        {inner}
      </P.Item>
    );
  }
  return (
    <P.Sub>
      <P.SubTrigger className={cls(styles.item)}>
        {inner}
        <Icon name="chevron-right" size="sm" className={styles.end} />
      </P.SubTrigger>
      <P.Portal>
        <P.SubContent className={cls(styles.surface, styles.menu)}>
          <Entries parts={P} entries={item.items} />
        </P.SubContent>
      </P.Portal>
    </P.Sub>
  );
}

function Entries(props: { parts: Parts; entries: MenuEntry[] }) {
  return props.entries.map((entry, index) =>
    entry === "separator" ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: separators have no identity of their own
      <props.parts.Separator key={`sep-${index}`} className={cls(styles.separator)} />
    ) : (
      <Item key={entry.label} parts={props.parts} item={entry} />
    ),
  );
}

interface DropdownProps {
  trigger: ReactNode;
  items: MenuEntry[];
  align?: "start" | "end";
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
          side="bottom"
          align={props.align ?? "end"}
          sideOffset={gap}
          avoidCollisions={false}
        >
          <Entries parts={Dropdown} entries={props.items} />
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
  const parts = Context as unknown as Parts;
  if (props.items.length === 0) return <>{props.children}</>;
  return (
    <Context.Root
      {...(props.onOpenChange ? { onOpenChange: props.onOpenChange } : {})}
      modal={false}
    >
      <Context.Trigger asChild>{props.children}</Context.Trigger>
      <Context.Portal>
        <Context.Content className={cls(styles.surface, styles.menu)} collisionPadding={edge}>
          <Entries parts={parts} entries={props.items} />
        </Context.Content>
      </Context.Portal>
    </Context.Root>
  );
}
