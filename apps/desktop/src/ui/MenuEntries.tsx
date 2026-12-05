import type * as Dropdown from "@radix-ui/react-dropdown-menu";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { cls } from "./cls";
import styles from "./Floating.module.css";
import { Icon, type IconName } from "./Icon";
import { useFloatingGaps } from "./placement";

export interface MenuItemData {
  label: string;
  icon?: IconName;
  /** A logo in place of the icon (a row of exchanges). */
  lead?: ReactNode;
  /** A quiet word at the end of the row: why it cannot be chosen, or a count. */
  note?: string;
  /** Shown, never chosen. */
  disabled?: boolean;
  danger?: boolean;
  onSelect?: () => void;
  /** A submenu: Right opens it, Left closes it. Without rows yet it draws no box. */
  items?: MenuEntry[];
  /** For a submenu: its accessible name, and whether it stands open when the menu shows (a reference state). */
  sub?: { label?: string; open?: boolean };
}

/** A line that says what the menu acts on («3 wallets»); it is not an item. */
export interface MenuHead {
  head: string;
}

export type MenuEntry = MenuItemData | MenuHead | "separator";

// The dropdown and the context menu of Radix are built the same way; one renderer serves both, so the row
// button, the right click, the Menu key and Shift+F10 show the same content (05-Interactions).
export type MenuParts = typeof Dropdown;

function Inner(props: { item: MenuItemData }) {
  const { item } = props;
  return (
    <>
      {item.lead ?? (item.icon ? <Icon name={item.icon} size="sm" /> : null)}
      <span>{item.label}</span>
      {item.note ? <span className={cls(styles.note)}>{item.note}</span> : null}
    </>
  );
}

/** A submenu beside its item (the reference `right-start`: a gap away, its first row level with the item). */
function Sub(props: { parts: MenuParts; item: MenuItemData; items: MenuEntry[] }) {
  const { parts: P, item } = props;
  const { gap, edge } = useFloatingGaps();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLDivElement>(null);
  const startsOpen = item.sub?.open === true;
  // Radix closes every submenu in its first effect, so one that stands open on show opens right after it.
  useEffect(() => {
    if (startsOpen) setOpen(true);
  }, [startsOpen]);
  // The name of the reference («Exchanges») instead of the text of the item Radix would name the submenu by.
  const name = item.sub?.label
    ? { "aria-label": item.sub.label, "aria-labelledby": undefined }
    : {};
  return (
    <P.Sub open={open} onOpenChange={setOpen}>
      <P.SubTrigger ref={trigger} className={cls(styles.item)}>
        <Inner item={item} />
        <Icon name="chevron-right" size="sm" className={styles.end} />
      </P.SubTrigger>
      {props.items.length > 0 ? (
        <P.Portal>
          <P.SubContent
            className={cls(styles.surface, styles.menu, styles.sub)}
            {...name}
            sideOffset={gap}
            alignOffset={-gap}
            collisionPadding={edge}
            // Escape closes this submenu only and goes back to its item; Radix would close the whole menu (Z02).
            onEscapeKeyDown={(event) => {
              event.preventDefault();
              setOpen(false);
              trigger.current?.focus();
            }}
          >
            <MenuEntries parts={P} entries={props.items} />
          </P.SubContent>
        </P.Portal>
      ) : null}
    </P.Sub>
  );
}

function Item(props: { parts: MenuParts; item: MenuItemData }) {
  const { parts: P, item } = props;
  if (item.items) return <Sub parts={P} item={item} items={item.items} />;
  return (
    <P.Item
      className={cls(styles.item)}
      data-danger={item.danger ? "" : undefined}
      data-row={item.lead ? "" : undefined}
      disabled={item.disabled === true}
      onSelect={item.onSelect}
    >
      <Inner item={item} />
    </P.Item>
  );
}

export function MenuEntries(props: { parts: MenuParts; entries: MenuEntry[] }) {
  const P = props.parts;
  return props.entries.map((entry, index) => {
    if (entry === "separator") {
      // biome-ignore lint/suspicious/noArrayIndexKey: separators have no identity of their own
      return <P.Separator key={`sep-${index}`} className={cls(styles.separator)} />;
    }
    if ("head" in entry) {
      return (
        <P.Label key={entry.head} className={cls(styles.head)}>
          {entry.head}
        </P.Label>
      );
    }
    return <Item key={entry.label} parts={P} item={entry} />;
  });
}
