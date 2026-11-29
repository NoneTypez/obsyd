import type { ReactNode } from "react";
import type { AccountRow } from "../../../core/exchanges-service";
import { useT } from "../../../core/i18n/I18nProvider";
import type { MenuEntry } from "../../../ui/Menu";
import { Table } from "../../../ui/table/Table";
import { useAccountColumns } from "./account-columns";

const DEFAULT_SORT = { id: "usd", desc: true };

/** What a row asks the page for: «Rights of …», «Change keys», «Remove account». */
export interface AccountActions {
  rights: (row: AccountRow) => void;
  keys: (row: AccountRow) => void;
  remove: (row: AccountRow) => void;
  /** «Deposit addresses»: the addresses tab of the card (E05); none for an own exchange (E09b). */
  addresses?: () => void;
}

/** The accounts of the exchange: the largest balance first; «⋯» changes keys, opens the deposit addresses or
 * removes. */
export function AccountsTable(props: {
  rows: AccountRow[];
  actions: AccountActions;
  sort?: { id: string; desc: boolean } | undefined;
  menuOpen?: string | undefined;
  after?: ReactNode;
}) {
  const { t } = useT();
  const { actions } = props;
  const columns = useAccountColumns(actions.rights);
  const menu = (row: AccountRow): MenuEntry[] => [
    { label: t("ex.accmenu.edit"), icon: "key", onSelect: () => actions.keys(row) },
    ...(actions.addresses
      ? [{ label: t("ex.accmenu.addresses"), icon: "link" as const, onSelect: actions.addresses }]
      : []),
    "separator",
    {
      label: t("ex.accmenu.remove"),
      icon: "trash",
      danger: true,
      onSelect: () => actions.remove(row),
    },
  ];
  return (
    <Table
      aria-label={t("ex.tab.accounts")}
      columns={columns}
      rows={props.rows}
      getRowId={(row) => row.id}
      menu={menu}
      initialSort={props.sort ?? DEFAULT_SORT}
      {...(props.menuOpen ? { menuOpen: props.menuOpen } : {})}
      after={props.after}
      labels={{
        selectAll: "",
        row: () => "",
        menu: t("common.button.more"),
        selection: t("common.selection"),
        selected: () => "",
      }}
    />
  );
}
