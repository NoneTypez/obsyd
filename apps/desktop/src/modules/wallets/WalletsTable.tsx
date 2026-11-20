import { useEffect, useMemo } from "react";
import { formatNumber } from "../../core/format";
import { useT } from "../../core/i18n/I18nProvider";
import type { WalletRow } from "../../core/wallets-service";
import { Button } from "../../ui/Button";
import type { MenuEntry } from "../../ui/Menu";
import { createSelectionStore } from "../../ui/table/selection";
import { Table } from "../../ui/table/Table";
import { copyAddress, type OpenWallet, useWalletColumns } from "./columns";

const DEFAULT_SORT = { id: "value", desc: true };

/** The selection bar of the reference; its actions come with W05 (assign, delete), W10 (batch) and W08 (export). */
function SelectionActions(props: { onClear: () => void }) {
  const { t } = useT();
  return (
    <>
      <Button iconOnly icon="more" aria-label={t("tx.menu.actions")} />
      <Button icon="profiles">{t("wl.bar.assign")}</Button>
      <Button icon="exchanges">{t("wl.bar.batch")}</Button>
      <Button icon="download">{t("wl.bar.export")}</Button>
      <Button kind="danger" icon="trash">
        {t("wl.bar.delete")}
      </Button>
      <Button
        kind="ghost"
        iconOnly
        icon="x"
        aria-label={t("pr.bar.clear")}
        onClick={props.onClear}
      />
    </>
  );
}

/** The wallets table: the most valuable first, selectable rows and a row menu. */
export function WalletsTable(props: {
  rows: WalletRow[];
  onOpen: OpenWallet;
  selected?: readonly string[] | undefined;
  sort?: { id: string; desc: boolean } | undefined;
}) {
  const { t, lang } = useT();
  const columns = useWalletColumns(props.onOpen);
  const selection = useMemo(() => createSelectionStore(), []);
  const { selected } = props;
  useEffect(() => {
    if (selected?.length) selection.getState().setAll(selected);
  }, [selection, selected]);
  const menu = (row: WalletRow): MenuEntry[] => [
    { label: t("wl.menu.copy"), icon: "copy", onSelect: () => copyAddress(row) },
  ];
  return (
    <Table
      aria-label={t("shell.nav.wallets")}
      columns={columns}
      rows={props.rows}
      getRowId={(row) => row.id}
      selection={selection}
      menu={menu}
      initialSort={props.sort ?? DEFAULT_SORT}
      selectionBar={() => <SelectionActions onClear={() => selection.getState().clear()} />}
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
