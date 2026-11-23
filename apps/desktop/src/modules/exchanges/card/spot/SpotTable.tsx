import { formatNumber } from "../../../../core/format";
import { useT } from "../../../../core/i18n/I18nProvider";
import type { SpotRow } from "../../../../core/spot-service";
import { Button } from "../../../../ui/Button";
import type { MenuEntry } from "../../../../ui/Menu";
import { type SelectionStore, useSelection } from "../../../../ui/table/selection";
import { Table } from "../../../../ui/table/Table";
import { useSpotColumns } from "./spot-columns";

const DEFAULT_SORT = { id: "usd", desc: true };

/** What a row and the selection bar ask the tab for. */
export interface SpotActions {
  /** «Sell…»: the order dialog on this asset. */
  order: (asset: string) => void;
  /** «Sell across all accounts» and «Sell selected»: the sale of these assets. */
  sell: (assets: string[]) => void;
}

/** «Sell selected» and the clearing cross of the selection bar. */
function SelectionActions(props: {
  selection: SelectionStore;
  rows: SpotRow[];
  onSell: (assets: string[]) => void;
}) {
  const { t } = useT();
  const selected = useSelection(props.selection);
  const assets = props.rows.filter((row) => selected.has(row.asset)).map((row) => row.asset);
  return (
    <>
      <Button kind="primary" icon="exchanges" onClick={() => props.onSell(assets)}>
        {t("ex.spot.sell")}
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

/** The spot assets of the exchange (EX-10): the largest value first unless the reference sorts by another column. */
export function SpotTable(props: {
  rows: SpotRow[];
  selection: SelectionStore;
  actions: SpotActions;
  sort?: { id: string; desc: boolean } | undefined;
  menuOpen?: string | undefined;
}) {
  const { t, lang } = useT();
  const { actions } = props;
  const columns = useSpotColumns(props.rows);
  const menu = (row: SpotRow): MenuEntry[] => [
    { label: t("ex.spotmenu.sell"), icon: "exchanges", onSelect: () => actions.order(row.asset) },
    { label: t("ex.spotmenu.sellAll"), icon: "send", onSelect: () => actions.sell([row.asset]) },
  ];
  return (
    <Table
      aria-label={t("ex.tab.spot")}
      columns={columns}
      rows={props.rows}
      getRowId={(row) => row.asset}
      selection={props.selection}
      menu={menu}
      initialSort={props.sort ?? DEFAULT_SORT}
      {...(props.menuOpen ? { menuOpen: props.menuOpen } : {})}
      selectionBar={() => (
        <SelectionActions selection={props.selection} rows={props.rows} onSell={actions.sell} />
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
