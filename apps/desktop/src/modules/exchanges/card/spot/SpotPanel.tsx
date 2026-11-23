import { useT } from "../../../../core/i18n/I18nProvider";
import { useService } from "../../../../core/services";
import type { CardPreset } from "../../../../core/stub/stub-exchange-card";
import { Button } from "../../../../ui/Button";
import { cls } from "../../../../ui/cls";
import { EmptyState } from "../../../../ui/EmptyState";
import { ErrorState } from "../../../../ui/ErrorState";
import { useReadyHold } from "../../../../ui/ReadySignal";
import { SearchField } from "../../../../ui/SearchField";
import { Skeleton } from "../../../../ui/Skeleton";
import type { ExchangeInfo } from "../../exchanges-view";
import cardStyles from "../Card.module.css";
import type { AccountsLoad } from "../use-exchange-card";
import { SpotOverlays } from "./SpotOverlays";
import { SpotTable } from "./SpotTable";
import { useSpotTab } from "./use-spot-tab";

// The placeholder rows of the reference: eight rows, five lines in the columns of the table.
const SKELETON_LINES = ["4%", "34%", "14%", "20%", "12%"];

function Loading() {
  return (
    <div className={cls(cardStyles.table, cardStyles.skeletons)}>
      {Array.from({ length: 8 }, (_, row) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: identical placeholder rows
        <div key={row} className={cls(cardStyles.skelrow)}>
          {SKELETON_LINES.map((width) => (
            <Skeleton key={width} width={width} />
          ))}
        </div>
      ))}
    </div>
  );
}

function Failed(props: { onRetry: () => void }) {
  const { t } = useT();
  return (
    <div className={cls(cardStyles.error)}>
      <ErrorState
        center
        title={t("ex.error.tab")}
        text={t("ex.spot.error")}
        onRetry={props.onRetry}
      />
    </div>
  );
}

function Empty() {
  const { t } = useT();
  return (
    <div className={cls(cardStyles.error)}>
      <EmptyState center icon="exchanges" title={t("ex.spot.empty")} />
    </div>
  );
}

/**
 * The spot tab (EX-10, EX-11; E07): search, «New order», the assets of every account with the selection bar
 * («Sell selected») and the row menu («Sell…», «Sell across all accounts»), the order and sale dialogs.
 */
export function SpotPanel(props: {
  info: ExchangeInfo;
  accounts: AccountsLoad;
  preset: CardPreset | undefined;
}) {
  const { t } = useT();
  const preset = props.preset?.tab === "spot" ? props.preset : undefined;
  const service = useService("spot");
  const dev = useService("dev");
  const tab = useSpotTab({ service, exchange: props.info.id, preset });
  const { load } = tab;
  useReadyHold(load.kind === "loading" && service !== undefined && dev?.state !== "loading");
  const actions = {
    order: (asset: string) => tab.setOpen({ kind: "order", asset }),
    sell: (assets: string[]) => assets.length > 0 && tab.setOpen({ kind: "sell", assets }),
  };
  const empty = load.kind === "ready" && load.rows.length === 0;
  return (
    <>
      <div className={cls(cardStyles.toolbar)}>
        <SearchField label={t("ex.spot.search")} value={tab.query} onChange={tab.setQuery} />
        <span className={cls(cardStyles.spacer)} />
        <Button size="sm" icon="plus" onClick={() => tab.setOpen({ kind: "order" })}>
          {t("ex.spot.order")}
        </Button>
      </div>
      {load.kind === "loading" ? <Loading /> : null}
      {load.kind === "error" ? <Failed onRetry={tab.retry} /> : null}
      {empty ? <Empty /> : null}
      {load.kind === "ready" && !empty ? (
        <div className={cls(cardStyles.table, cardStyles.flush)}>
          <SpotTable
            rows={tab.rows}
            selection={tab.selection}
            actions={{ order: actions.order, sell: (assets) => void actions.sell(assets) }}
            sort={preset?.sort}
            menuOpen={preset?.overlay === "spot-menu" ? (preset.target ?? "ARB") : undefined}
          />
        </div>
      ) : null}
      {service && tab.open ? (
        <SpotOverlays
          open={tab.open}
          service={service}
          exchange={props.info.id}
          rows={tab.all ?? []}
          accounts={props.accounts}
          preset={preset}
          onClose={() => tab.setOpen(null)}
          onSold={tab.sold}
        />
      ) : null}
    </>
  );
}
