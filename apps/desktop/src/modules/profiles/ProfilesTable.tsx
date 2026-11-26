import { useEffect, useMemo } from "react";
import { formatNumber, formatUsdRaw } from "../../core/format";
import { useT } from "../../core/i18n/I18nProvider";
import type { Lang } from "../../core/i18n/lang";
import { usdSortKey } from "../../core/money";
import type { ProfileRow } from "../../core/profiles-service";
import type { WalletMenuPreset } from "../../core/stub/wallet-menu-presets";
import { Button } from "../../ui/Button";
import { DropdownMenu } from "../../ui/Menu";
import { type SelectionStore, useSelection } from "../../ui/table/selection";
import { Table } from "../../ui/table/Table";
import { type ColumnRoom, useProfileColumns } from "./columns";
import { type ProfileActions, type ProfileMenu, useProfileMenu } from "./menu/use-profile-menu";

const DEFAULT_SORT = { id: "value", desc: true };

/** The most networks and the largest value of the list (exactly, by `usdSortKey`). */
function columnRoom(rows: ProfileRow[], lang: Lang): ColumnRoom {
  let slots = 1;
  let largest: { key: bigint; usd: NonNullable<ProfileRow["usd"]> } | null = null;
  for (const row of rows) {
    slots = Math.max(slots, row.chains.length);
    const key = usdSortKey(row.usd);
    if (row.usd && key !== null && (largest === null || key > largest.key)) {
      largest = { key, usd: row.usd };
    }
  }
  const value = largest ? formatUsdRaw(lang, largest.usd.raw, largest.usd.decimals) : "";
  return { slots, value };
}
/** The selection bar of the reference: the menu of the selection, move (P02), the run (RN, Q55), export (P06) and
 * delete (P02). */
function SelectionActions(props: {
  selection: SelectionStore;
  actions: ProfileActions;
  menu: ProfileMenu;
  /** The menu stands open on show (a reference state). */
  menuOpen: boolean;
}) {
  const { t } = useT();
  const ids = useSelection(props.selection);
  const picked = () => [...ids];
  return (
    <>
      <DropdownMenu
        side="top"
        items={props.menu.bar}
        onOpenChange={props.menu.onBarOpen}
        {...(props.menuOpen ? { defaultOpen: true } : {})}
        trigger={
          <Button iconOnly icon="more" id={props.menu.barId} aria-label={t("tx.menu.actions")} />
        }
      />
      <Button icon="folder" onClick={() => props.actions.onMove(picked())}>
        {t("pr.bar.move")}
      </Button>
      <Button icon="runs">{t("pr.bar.run")}</Button>
      <Button icon="download" onClick={() => props.actions.onExport(picked())}>
        {t("pr.bar.export")}
      </Button>
      <Button kind="danger" icon="trash" onClick={() => props.actions.onDelete(picked())}>
        {t("pr.bar.delete")}
      </Button>
      <Button
        kind="ghost"
        iconOnly
        icon="x"
        aria-label={t("pr.bar.clear")}
        onClick={() => props.selection.getState().clear()}
      />
    </>
  );
}

/** The profiles table: the most valuable first, selectable rows, and one menu for a row and for the selection. */
export function ProfilesTable(props: {
  rows: ProfileRow[];
  /** Every profile of the list (the selection may hold rows the filter hides): their wallets for the menu. */
  all: readonly ProfileRow[];
  groups: ReadonlyMap<string, string>;
  selection: SelectionStore;
  actions: ProfileActions;
  selected?: readonly string[] | undefined;
  sort?: { id: string; desc: boolean } | undefined;
  /** The menu a reference state holds open. */
  menu?: WalletMenuPreset | undefined;
}) {
  const { t, lang } = useT();
  const room = useMemo(() => columnRoom(props.rows, lang), [props.rows, lang]);
  const columns = useProfileColumns(props.groups, room);
  const { selected, selection } = props;
  const menu = useProfileMenu(selection, props.all, props.actions, props.menu);
  useEffect(() => {
    if (selected?.length) selection.getState().setAll(selected);
  }, [selection, selected]);
  return (
    <Table
      aria-label={t("shell.nav.profiles")}
      columns={columns}
      rows={props.rows}
      getRowId={(row) => row.id}
      selection={selection}
      menu={menu.row}
      onMenuOpen={menu.onRowOpen}
      {...(props.menu?.target ? { menuOpen: props.menu.target } : {})}
      initialSort={props.sort ?? DEFAULT_SORT}
      selectionBar={() => (
        <SelectionActions
          selection={selection}
          actions={props.actions}
          menu={menu}
          menuOpen={props.menu !== undefined && props.menu.target === undefined}
        />
      )}
      labels={{
        selectAll: t("pr.col.selectAll"),
        row: () => t("pr.col.select"),
        menu: t("common.button.more"),
        selection: t("common.selection"),
        selected: (count) => t("pr.selected", { count: formatNumber(lang, count) }),
      }}
    />
  );
}
