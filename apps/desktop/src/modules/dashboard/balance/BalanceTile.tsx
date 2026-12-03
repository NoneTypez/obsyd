import { formatSignedPercent, formatTime, formatUsdRaw } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import type { ChartPeriod, PortfolioChart } from "../../../core/portfolio-service";
import { cls } from "../../../ui/cls";
import { EmptyState } from "../../../ui/EmptyState";
import { ErrorState } from "../../../ui/ErrorState";
import { Segmented } from "../../../ui/Segmented";
import { Skeleton, Skeletons } from "../../../ui/Skeleton";
import styles from "../Dashboard.module.css";
import type { DashboardData } from "../use-dashboard-data";
import { BalanceInfo } from "./BalanceInfo";
import { changeOf, hasHistory } from "./balance-view";
import { Chart } from "./Chart";
import { TIP_AT } from "./chart-geometry";
import { NetworkMenu } from "./NetworkMenu";

const PERIODS: ChartPeriod[] = ["24h", "7d", "30d", "90d"];

/** Which overlay of the reference the tile opens with (`network-menu`, `balance-info`, `chart-tip`). */
export type BalanceOverlay = "network-menu" | "balance-info" | "chart-tip" | undefined;

interface TileProps {
  data: DashboardData;
  offline: boolean;
  overlay?: BalanceOverlay;
}

/** «Total balance» (DB-01): the total of the chosen network, the change of the period, the chart and its footer. */
export function BalanceTile(props: TileProps) {
  const { t } = useT();
  const { chart } = props.data;
  if (chart.kind === "loading") {
    return (
      <div className={cls(styles.bal)}>
        <Skeletons widths={["34%", "18%"]} />
        <span className={cls(styles.chartSkeleton)}>
          <Skeleton block />
        </span>
      </div>
    );
  }
  if (chart.kind === "error") {
    return (
      <ErrorState
        title={t("dash.error.title")}
        text={t("dash.error.text")}
        onRetry={props.data.retryChart}
      />
    );
  }
  return <Balance {...props} chart={chart.value} />;
}

function Balance(props: TileProps & { chart: PortfolioChart }) {
  const { t, lang, plural } = useT();
  const { data, chart } = props;
  const latest = chart.latest;
  const overview = data.overview.kind === "ready" ? data.overview.value : undefined;
  const time = latest ? formatTime(lang, latest.ts) : t("lg.none");
  const history = hasHistory(chart.points);
  const tip =
    props.overlay === "chart-tip" ? Math.round((chart.points.length - 1) * TIP_AT) : undefined;
  return (
    <div className={cls(styles.bal)}>
      <div className={cls(styles.balHead)}>
        <Total chart={chart} />
        <div className={cls(styles.controls)}>
          <NetworkMenu
            value={data.network}
            onChange={data.setNetwork}
            defaultOpen={props.overlay === "network-menu"}
          />
          <Segmented
            label={t("dash.balance.change")}
            value={data.period}
            options={PERIODS.map((p) => ({ value: p, label: t(`dash.balance.period.${p}`) }))}
            onChange={data.setPeriod}
          />
          <BalanceInfo
            time={time}
            unpriced={overview?.unpriced ?? 0}
            defaultOpen={props.overlay === "balance-info"}
          />
        </div>
      </div>
      <div className={cls(styles.graph)}>
        {history ? (
          <Chart points={chart.points} tip={tip} />
        ) : (
          <EmptyState icon="clock" text={t("dash.balance.nohistory")} center />
        )}
      </div>
      <Foot wallets={overview?.wallets} time={time} offline={props.offline} plural={plural} />
    </div>
  );
}

function Total(props: { chart: PortfolioChart }) {
  const { t, lang } = useT();
  const latest = props.chart.latest;
  const change = changeOf(props.chart.points);
  const caption = <span className={cls(styles.muted)}>{t("dash.balance.change")}</span>;
  return (
    <div>
      <div className={cls(styles.total)}>
        {latest ? formatUsdRaw(lang, latest.usd.raw, latest.usd.decimals) : t("lg.none")}
      </div>
      <div
        className={cls(
          styles.delta,
          change ? (change.negative ? styles.negative : styles.positive) : undefined,
        )}
      >
        {change
          ? `${change.negative ? "−" : "+"}${formatUsdRaw(lang, change.abs.raw, change.abs.decimals)} · ${formatSignedPercent(lang, change.share)} `
          : null}
        {caption}
      </div>
    </div>
  );
}

function Foot(props: {
  wallets: number | undefined;
  time: string;
  offline: boolean;
  plural: (key: string, count: number) => string;
}) {
  const { t } = useT();
  return (
    <div className={cls(styles.balFoot)}>
      <span>
        {props.wallets === undefined ? null : props.plural("dash.balance.wallets", props.wallets)}
      </span>
      <span>
        {props.offline
          ? t("dash.balance.stale", { time: props.time })
          : t("dash.balance.updated", { time: props.time })}
      </span>
    </div>
  );
}
