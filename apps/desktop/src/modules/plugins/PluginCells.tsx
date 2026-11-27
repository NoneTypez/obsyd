import { useT } from "../../core/i18n/I18nProvider";
import type { PluginRow } from "../../core/plugins-service";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import { DropdownMenu } from "../../ui/Menu";
import { Switch } from "../../ui/Switch";
import styles from "./Plugins.module.css";
import { shortHash } from "./plugins-view";

/** What the rows can do: open the plugin card (PL05), the switch and the menu items. */
export interface RowActions {
  onOpen: (row: PluginRow) => void;
  onToggle: (row: PluginRow, on: boolean) => void;
  onDelete: (row: PluginRow) => void;
  /** The row whose menu a reference state holds open. */
  menuOpen?: string | undefined;
}

/** The name and the description: a link to the plugin card for a plugin (PL05), plain for an adapter (E09). */
export function NameCell(props: { row: PluginRow; onOpen: (row: PluginRow) => void }) {
  const { row } = props;
  const inner = (
    <>
      <span className={cls(styles.ellipsis)}>{row.name}</span>
      <span className={cls(styles.ellipsis, styles.desc)}>{row.description}</span>
    </>
  );
  if (row.kind === "adapter") return <span className={cls(styles.name)}>{inner}</span>;
  return (
    <button
      type="button"
      className={cls(styles.rowlink, styles.name)}
      onClick={() => props.onOpen(row)}
    >
      {inner}
    </button>
  );
}

/** The whole hash is the cell's title; the eight and four digits are only its caption (ADR 0080 p. 11). */
export function HashCell(props: { hash: string }) {
  return (
    <span className={cls(styles.mono, styles.muted)} title={props.hash}>
      {shortHash(props.hash)}
    </span>
  );
}

/** The switch always says its state as a word; its name says what a press does. */
export function SwitchCell(props: { row: PluginRow; actions: RowActions }) {
  const { t } = useT();
  const { row } = props;
  return (
    <Switch
      label={t(row.enabled ? "pl.status.on" : "pl.status.off")}
      name={t(row.enabled ? "pl.switch.disable" : "pl.switch.enable", { name: row.name })}
      checked={row.enabled}
      onChange={(on) => props.actions.onToggle(row, on)}
    />
  );
}

/** «⋯»: Open (PL05), Enable or Disable, Delete; an adapter has no card. */
export function MenuCell(props: { row: PluginRow; actions: RowActions }) {
  const { t } = useT();
  const { row, actions } = props;
  const toggle = row.enabled
    ? {
        label: t("pl.menu.disable"),
        icon: "stop" as const,
        onSelect: () => actions.onToggle(row, false),
      }
    : {
        label: t("pl.menu.enable"),
        icon: "check" as const,
        onSelect: () => actions.onToggle(row, true),
      };
  const open = {
    label: t("pl.menu.open"),
    icon: "plugins" as const,
    onSelect: () => actions.onOpen(row),
  };
  const remove = {
    label: t("pl.menu.delete"),
    icon: "trash" as const,
    danger: true,
    onSelect: () => actions.onDelete(row),
  };
  const items = [...(row.kind === "adapter" ? [] : [open]), toggle, "separator" as const, remove];
  const trigger = (
    <Button kind="ghost" size="sm" iconOnly icon="more" aria-label={t("common.button.more")} />
  );
  return <DropdownMenu trigger={trigger} items={items} defaultOpen={actions.menuOpen === row.id} />;
}
