import { formatNumber } from "../../core/format";
import { useT } from "../../core/i18n/I18nProvider";
import type { WalletRow } from "../../core/wallets-service";
import { Button } from "../../ui/Button";
import type { MenuEntry } from "../../ui/Menu";
import { type SelectionStore, useSelection } from "../../ui/table/selection";
import { Table } from "../../ui/table/Table";
import { copyAddress, type OpenWallet, useWalletColumns } from "./columns";

const DEFAULT_SORT = { id: "value", desc: true };

/** What the rows and the selection bar can do (W02 panel, W05 assign, delete, key). */
export interface WalletActions {
  onOpen: OpenWallet;
  onAssign: (walletIds: string[]) => void;
  onDelete: (walletIds: string[]) => void;
  onKey: (walletId: string) => void;
  /** «Export CSV» of these rows (W08). */
  onExport: (walletIds: string[]) => void;
}

/** The selection bar of the reference: assign and delete (W05), export (W08); batch (W10) comes later. */
function SelectionActions(props: { selection: SelectionStore; actions: WalletActions }) {
  const { t } = useT();
  const ids = [...useSelection(props.selection)];
  return (
    <>
      <Button iconOnly icon="more" aria-label={t("tx.menu.actions")} />
      <Button icon="profiles" onClick={() => props.actions.onAssign(ids)}>
        {t("wl.bar.assign")}
      </Button>
      <Button icon="exchanges">{t("wl.bar.batch")}</Button>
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

/** The row menu of the reference without the transfers of later tasks (send W07, deposit and withdraw T*). */
function useRowMenu(actions: WalletActions) {
  const { t } = useT();
  return (row: WalletRow): MenuEntry[] => [
    {
      label: t("wl.menu.open"),
      icon: "wallets",
      onSelect: () => actions.onOpen(row, document.activeElement as HTMLElement),
    },
    { label: t("wl.menu.copy"), icon: "copy", onSelect: () => copyAddress(row) },
    { label: t("wl.menu.key"), icon: "key", onSelect: () => actions.onKey(row.id) },
    "separator",
    { label: t("wl.menu.assign"), icon: "profiles", onSelect: () => actions.onAssign([row.id]) },
    { label: t("tx.menu.export"), icon: "download", onSelect: () => actions.onExport([row.id]) },
    "separator",
    {
      label: t("wl.menu.delete"),
      icon: "trash",
      danger: true,
      onSelect: () => actions.onDelete([row.id]),
    },
  ];
}

/** The wallets table: the most valuable first, selectable rows and a row menu. */
export function WalletsTable(props: {
  rows: WalletRow[];
  selection: SelectionStore;
  actions: WalletActions;
  sort?: { id: string; desc: boolean } | undefined;
}) {
  const { t, lang } = useT();
  const columns = useWalletColumns(props.actions.onOpen);
  const menu = useRowMenu(props.actions);
  return (
    <Table
      aria-label={t("shell.nav.wallets")}
      columns={columns}
      rows={props.rows}
      getRowId={(row) => row.id}
      selection={props.selection}
      menu={menu}
      initialSort={props.sort ?? DEFAULT_SORT}
      selectionBar={() => <SelectionActions selection={props.selection} actions={props.actions} />}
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
