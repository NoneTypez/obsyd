import { useEffect, useMemo } from "react";
import { formatNumber, formatUsdRaw } from "../../core/format";
import { useT } from "../../core/i18n/I18nProvider";
import type { Lang } from "../../core/i18n/lang";
import { usdSortKey } from "../../core/money";
import type { ProfileRow } from "../../core/profiles-service";
import { Button } from "../../ui/Button";
import { createSelectionStore } from "../../ui/table/selection";
import { Table } from "../../ui/table/Table";
import { type ColumnRoom, useProfileColumns } from "./columns";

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
const NO_ITEMS = () => [];

/** The selection bar of the reference; its actions come with P02 (move, delete), P06 (export) and RN (run). */
function SelectionActions(props: { onClear: () => void }) {
  const { t } = useT();
  return (
    <>
      <Button iconOnly icon="more" aria-label={t("tx.menu.actions")} />
      <Button icon="folder">{t("pr.bar.move")}</Button>
      <Button icon="runs">{t("pr.bar.run")}</Button>
      <Button icon="download">{t("pr.bar.export")}</Button>
      <Button kind="danger" icon="trash">
        {t("pr.bar.delete")}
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

/** The profiles table: the most valuable first, selectable rows; the row menu is filled by P06. */
export function ProfilesTable(props: {
  rows: ProfileRow[];
  groups: ReadonlyMap<string, string>;
  selected?: readonly string[] | undefined;
  sort?: { id: string; desc: boolean } | undefined;
}) {
  const { t, lang } = useT();
  const room = useMemo(() => columnRoom(props.rows, lang), [props.rows, lang]);
  const columns = useProfileColumns(props.groups, room);
  const selection = useMemo(() => createSelectionStore(), []);
  const { selected } = props;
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
      menu={NO_ITEMS}
      initialSort={props.sort ?? DEFAULT_SORT}
      selectionBar={() => <SelectionActions onClear={() => selection.getState().clear()} />}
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
