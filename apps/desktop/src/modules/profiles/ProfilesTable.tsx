import { useEffect, useMemo } from "react";
import { formatNumber } from "../../core/format";
import { useT } from "../../core/i18n/I18nProvider";
import type { ProfileRow } from "../../core/profiles-service";
import { Button } from "../../ui/Button";
import { createSelectionStore } from "../../ui/table/selection";
import { Table } from "../../ui/table/Table";
import { useProfileColumns } from "./columns";

const DEFAULT_SORT = { id: "value", desc: true };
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
  const columns = useProfileColumns(props.groups);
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
