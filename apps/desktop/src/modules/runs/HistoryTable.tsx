import { formatNumber } from "../../core/format";
import { useT } from "../../core/i18n/I18nProvider";
import type { RunRow } from "../../core/runs-service";
import type { MenuEntry } from "../../ui/Menu";
import { Table } from "../../ui/table/Table";
import { useHistoryColumns } from "./columns";

const DEFAULT_SORT = { id: "start", desc: true };

/**
 * The one list of a run's «⋯» (prototype `run-menu`): «Open run» (RN04), «Open in log» (L01) and «New run like
 * this» (RN03) are drawn without an action until their tasks (Q55).
 */
function runMenu(t: (key: string) => string): MenuEntry[] {
  return [
    { label: t("rn.menu.open"), icon: "runs" },
    { label: t("rn.menu.log"), icon: "log" },
    { label: t("rn.menu.again"), icon: "plus" },
  ];
}

/** The history: the newest start first, no selection, one menu per row. */
export function HistoryTable(props: {
  rows: RunRow[];
  sort?: { id: string; desc: boolean } | undefined;
  /** The run whose menu a reference state holds open. */
  menuOpen?: string | undefined;
}) {
  const { t, lang } = useT();
  const columns = useHistoryColumns();
  return (
    <Table
      aria-label={t("rn.hist.title")}
      layout="fixed"
      columns={columns}
      rows={props.rows}
      getRowId={(row) => row.id}
      menu={() => runMenu(t)}
      {...(props.menuOpen ? { menuOpen: props.menuOpen } : {})}
      initialSort={props.sort ?? DEFAULT_SORT}
      labels={{
        selectAll: "",
        row: () => "",
        menu: t("common.button.more"),
        selection: t("common.selection"),
        selected: (count) => formatNumber(lang, count),
      }}
    />
  );
}
