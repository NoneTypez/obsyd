import type { DepositRow } from "../../../../core/deposits-service";
import { formatNumber } from "../../../../core/format";
import { useT } from "../../../../core/i18n/I18nProvider";
import { Button } from "../../../../ui/Button";
import type { MenuEntry } from "../../../../ui/Menu";
import { type SelectionStore, useSelection } from "../../../../ui/table/selection";
import { Table } from "../../../../ui/table/Table";
import { copyDeposit, useAddressColumns } from "./address-columns";

/** What a row and the selection bar ask the tab for. */
export interface AddressActions {
  edit: (row: DepositRow) => void;
  clear: (ids: string[]) => void;
  /** «Deposit to exchange» from the wallets of these rows (E06). */
  deposit: (ids: string[]) => void;
}

/** The selection bar of the reference: «Deposit to exchange» (the transfer dialog, E06) and «Clear addresses». */
function SelectionActions(props: { selection: SelectionStore; actions: AddressActions }) {
  const { t } = useT();
  const ids = [...useSelection(props.selection)];
  return (
    <>
      <Button icon="send" onClick={() => props.actions.deposit(ids)}>
        {t("ex.bar.deposit")}
      </Button>
      <Button kind="danger" icon="trash" onClick={() => props.actions.clear(ids)}>
        {t("ex.bar.clear")}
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

/** The bindings of the exchange in the order the core gives (addresses first); the wallet column sorts. */
export function AddressesTable(props: {
  rows: DepositRow[];
  selection: SelectionStore;
  actions: AddressActions;
  sort?: { id: string; desc: boolean } | undefined;
  menuOpen?: string | undefined;
}) {
  const { t, lang } = useT();
  const { actions } = props;
  const columns = useAddressColumns();
  const menu = (row: DepositRow): MenuEntry[] => [
    { label: t("ex.addrmenu.edit"), icon: "edit", onSelect: () => actions.edit(row) },
    { label: t("wl.menu.copy"), icon: "copy", onSelect: () => copyDeposit(row) },
    "separator",
    {
      label: t("ex.addrmenu.clear"),
      icon: "trash",
      danger: true,
      onSelect: () => actions.clear([row.id]),
    },
  ];
  return (
    <Table
      aria-label={t("ex.tab.addresses")}
      layout="fixed"
      columns={columns}
      rows={props.rows}
      getRowId={(row) => row.id}
      selection={props.selection}
      menu={menu}
      {...(props.sort ? { initialSort: props.sort } : {})}
      {...(props.menuOpen ? { menuOpen: props.menuOpen } : {})}
      selectionBar={() => <SelectionActions selection={props.selection} actions={actions} />}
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
