import { useNavigate } from "react-router";
import { formatNumber } from "../../core/format";
import { useT } from "../../core/i18n/I18nProvider";
import type { RunRow } from "../../core/runs-service";
import type { MenuEntry } from "../../ui/Menu";
import { Table } from "../../ui/table/Table";
import { useHistoryColumns } from "./columns";

const DEFAULT_SORT = { id: "start", desc: true };

/**
 * The one list of a run's «⋯» (prototype `run-menu`): «Open run» opens its card (RN04), «Open in log» the
 * journal on its lines (L01), «New run like this» the wizard on that run's limits (RN03).
 */
function runMenu(
  t: (key: string) => string,
  go: { open: () => void; log: () => void; again: () => void },
): MenuEntry[] {
  const { open, log, again } = go;
  return [
    { label: t("rn.menu.open"), icon: "runs", onSelect: open },
    { label: t("rn.menu.log"), icon: "log", onSelect: log },
    { label: t("rn.menu.again"), icon: "plus", onSelect: again },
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
  const navigate = useNavigate();
  return (
    <Table
      aria-label={t("rn.hist.title")}
      layout="fixed"
      columns={columns}
      rows={props.rows}
      getRowId={(row) => row.id}
      menu={(row) =>
        runMenu(t, {
          open: () => navigate(`/runs/${row.id}`),
          log: () => navigate("/log", { state: { run: row.id } }),
          again: () => navigate("/runs/new", { state: { like: row.id } }),
        })
      }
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
