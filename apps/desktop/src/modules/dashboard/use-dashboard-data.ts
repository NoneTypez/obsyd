import { useCallback, useEffect, useRef, useState } from "react";
import type { DashboardOverview } from "../../core/dashboard-service";
import type { ChartPeriod, PortfolioChart } from "../../core/portfolio-service";
import { useService } from "../../core/services";
import { useReadyHold } from "../../ui/ReadySignal";
import { useAlive } from "../../ui/useAlive";
import { type Read, useLatestRead } from "./latest-read";
import { type TileData, useTileData } from "./use-tile-data";

// The data of the dashboard's own tiles (B03): the portfolio series of the chosen network and period, and the
// overview of the core (wallet count, unpriced wallets, top wallets, steps of «Get started», statistics, To Do), and
// the reads of the other tiles (B04). A later answer of an earlier question is dropped; «Refresh balances» refreshes
// through the wallets service and reads them again.

/** The menu's «All networks»: the core's series of every network (`null`). */
export const ALL_NETWORKS = "all";

export type { Read };

/** «Refresh balances»: busy while the core refreshes (also on its own timer); `done` reads the dashboard again. */
function useRefresh(done: () => void) {
  const wallets = useService("wallets");
  const alive = useAlive();
  const pressed = useRef(false);
  const [manual, setManual] = useState(false);
  const [running, setRunning] = useState(false);
  useEffect(
    () =>
      wallets?.onRefresh((now) => {
        setRunning(now);
        if (!now && !pressed.current) done();
      }),
    [wallets, done],
  );
  const busy = manual || running;
  const refresh = async () => {
    if (!wallets || busy) return;
    pressed.current = true;
    setManual(true);
    await wallets.refresh().catch(() => undefined);
    pressed.current = false;
    if (alive.current) setManual(false);
    done();
  };
  return { busy, refresh };
}

export interface DashboardData {
  network: string;
  period: ChartPeriod;
  chart: Read<PortfolioChart>;
  overview: Read<DashboardOverview>;
  setNetwork: (network: string) => void;
  setPeriod: (period: ChartPeriod) => void;
  retryChart: () => void;
  retryOverview: () => void;
  busy: boolean;
  refresh: () => Promise<void>;
  tiles: TileData;
}

export function useDashboardData(): DashboardData {
  const portfolio = useService("portfolio");
  const dashboard = useService("dashboard");
  const [network, setNetwork] = useState(ALL_NETWORKS);
  const [period, setPeriod] = useState<ChartPeriod>("30d");
  const [chartRound, setChartRound] = useState(0);
  const [overviewRound, setOverviewRound] = useState(0);
  const series = network === ALL_NETWORKS ? null : network;
  const chart = useLatestRead(
    portfolio && (() => portfolio.chart(series, period)),
    `${network} ${period} ${chartRound}`,
  );
  const overview = useLatestRead(dashboard && (() => dashboard.overview()), `${overviewRound}`);
  const retryChart = useCallback(() => setChartRound((n) => n + 1), []);
  const retryOverview = useCallback(() => setOverviewRound((n) => n + 1), []);
  const [refreshed, setRefreshed] = useState(0);
  const reload = useCallback(() => {
    retryChart();
    retryOverview();
    setRefreshed((n) => n + 1);
  }, [retryChart, retryOverview]);
  const tiles = useTileData(refreshed);
  const { busy, refresh } = useRefresh(reload);
  // The reference's loading state never answers: it is shot as it stands.
  const still = useService("dev")?.state === "loading";
  const loading = chart.kind === "loading" || overview.kind === "loading" || tiles.loading;
  useReadyHold(loading && !still && portfolio !== undefined && dashboard !== undefined);
  return {
    network,
    period,
    chart,
    overview,
    setNetwork,
    setPeriod,
    retryChart,
    retryOverview,
    busy,
    refresh,
    tiles,
  };
}
