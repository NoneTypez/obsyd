import { useNavigate } from "react-router";
import { formatNumber } from "../../core/format";
import { useT } from "../../core/i18n/I18nProvider";
import type { WalletMenuPreset } from "../../core/stub/wallet-menu-presets";
import type { WalletRow } from "../../core/wallets-service";
import { Button } from "../../ui/Button";
import { DropdownMenu } from "../../ui/Menu";
import { type SelectionStore, useSelection } from "../../ui/table/selection";
import { Table } from "../../ui/table/Table";
import { useWalletColumns } from "./columns";
import { useWalletMenu, type WalletActions, type WalletMenu } from "./menu/use-wallet-menu";

const DEFAULT_SORT = { id: "value", desc: true };

/** The selection bar of the reference: the menu of the selection (W09), assign and delete (W05), export (W08), and
 * «Batch send», the setup of a batch of the chosen wallets (B01). */
function SelectionActions(props: {
  selection: SelectionStore;
  actions: WalletActions;
  menu: WalletMenu;
  /** The menu stands open on show (a reference state). */
  menuOpen: boolean;
}) {
  const { t } = useT();
  const navigate = useNavigate();
  const ids = [...useSelection(props.selection)];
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
      <Button icon="profiles" onClick={() => props.actions.onAssign(ids)}>
        {t("wl.bar.assign")}
      </Button>
      <Button
        icon="exchanges"
        onClick={() => navigate("/wallets/batch", { state: { walletIds: ids } })}
      >
        {t("wl.bar.batch")}
      </Button>
      <Button icon="download" onClick={() => props.actions.onExport(ids)}>
        {t("wl.bar.export")}
      </Button>
      <Button kind="danger" icon="trash" onClick={() => props.actions.onDelete(ids)}>
        {t("wl.bar.delete")}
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

/** The wallets table: the most valuable first, selectable rows, and one menu for a row and for the selection. */
export function WalletsTable(props: {
  rows: WalletRow[];
  selection: SelectionStore;
  actions: WalletActions;
  sort?: { id: string; desc: boolean } | undefined;
  /** The menu a reference state holds open. */
  menu?: WalletMenuPreset | undefined;
}) {
  const { t, lang } = useT();
  const columns = useWalletColumns(props.actions.onOpen);
  const menu = useWalletMenu(props.selection, props.actions, props.menu);
  const onBar = props.menu !== undefined && props.menu.target === undefined;
  return (
    <Table
      aria-label={t("shell.nav.wallets")}
      columns={columns}
      rows={props.rows}
      getRowId={(row) => row.id}
      selection={props.selection}
      menu={menu.row}
      onMenuOpen={menu.onRowOpen}
      {...(props.menu?.target ? { menuOpen: props.menu.target } : {})}
      initialSort={props.sort ?? DEFAULT_SORT}
      selectionBar={() => (
        <SelectionActions
          selection={props.selection}
          actions={props.actions}
          menu={menu}
          menuOpen={onBar}
        />
      )}
      labels={{
        selectAll: t("wl.col.selectAll"),
        row: () => t("wl.col.select"),
        menu: t("common.button.more"),
        selection: t("common.selection"),
        selected: (count) => t("pr.selected", { count: formatNumber(lang, count) }),
      }}
    />
  );
}
