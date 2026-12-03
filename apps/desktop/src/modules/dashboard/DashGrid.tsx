import type { CSSProperties } from "react";
import type { LayoutItem } from "../../core/dashboard-service";
import { formatTime } from "../../core/format";
import { useT } from "../../core/i18n/I18nProvider";
import { cls } from "../../ui/cls";
import { Pill } from "../../ui/Pill";
import { Skeletons } from "../../ui/Skeleton";
import { type BalanceOverlay, BalanceTile } from "./balance/BalanceTile";
import styles from "./Dashboard.module.css";
import { rows } from "./layout/layout-engine";
import { MIN_ROWS, specOf } from "./layout/widget-specs";
import { TopWallets } from "./top/TopWallets";
import type { DashboardData } from "./use-dashboard-data";
import { Widget } from "./Widget";
import { WidgetLink } from "./WidgetLink";

/** The lines a later tile (B04) shows while the dashboard loads, as the reference draws them (`skel(...)`). */
const LOADING: Record<string, string[]> = {
  quotes: ["100%", "100%", "100%", "100%", "100%", "100%"],
  work: ["60%", "100%", "60%", "100%"],
  projects: ["100%", "100%", "100%", "100%"],
  log: ["100%", "100%", "100%", "100%"],
  stats: ["50%", "50%", "50%", "50%"],
};

interface GridProps {
  items: readonly LayoutItem[];
  data: DashboardData;
  offline: boolean;
  overlay?: BalanceOverlay;
}

/** «Saved at …» beside the title of a tile while the sources are silent. */
function useStaleMark(props: GridProps) {
  const { t, lang } = useT();
  const latest = props.data.chart.kind === "ready" ? props.data.chart.value.latest : null;
  if (!props.offline || !latest) return undefined;
  return <Pill icon="clock">{t("dash.balance.stale", { time: formatTime(lang, latest.ts) })}</Pill>;
}

/**
 * The tiles on the 12-column grid of B02 (DB-01). B03 fills the balance and the top wallets; the other tiles of
 * the reference stand in their places with their titles (skeleton lines while the dashboard loads, then no data
 * until B04), and the futures tile, shown only with positions, is left out.
 */
export function DashGrid(props: GridProps) {
  const { t } = useT();
  const stale = useStaleMark(props);
  const loading = props.data.chart.kind === "loading" || props.data.overview.kind === "loading";
  const shown = props.items.filter((item) => !specOf(item.id).onlyWithData);
  const grid = { "--rows": Math.max(MIN_ROWS, rows(shown)) } as CSSProperties;
  return (
    <div className={cls(styles.grid)} style={grid}>
      {shown.map((item) => {
        const title = t(`dash.w.${item.id}`);
        if (item.id === "balance") {
          return (
            <Widget key={item.id} item={item} title={title}>
              <BalanceTile data={props.data} offline={props.offline} overlay={props.overlay} />
            </Widget>
          );
        }
        if (item.id === "top") {
          return (
            <Widget
              key={item.id}
              item={item}
              title={title}
              meta={stale}
              watch={props.data.overview}
              foot={
                props.data.overview.kind === "ready" ? (
                  <WidgetLink label={t("dash.link.wallets")} to="/wallets" />
                ) : null
              }
            >
              <TopWallets overview={props.data.overview} onRetry={props.data.retryOverview} />
            </Widget>
          );
        }
        const lines = LOADING[item.id];
        return (
          <Widget key={item.id} item={item} title={title}>
            {loading && lines ? <Skeletons widths={lines} /> : null}
          </Widget>
        );
      })}
    </div>
  );
}
