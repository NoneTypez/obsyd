import { useCallback, useEffect, useRef, useState } from "react";
import type { DashboardOverview } from "../../core/dashboard-service";
import type { ChartPeriod, PortfolioChart } from "../../core/portfolio-service";
import { useService } from "../../core/services";
import { useReadyHold } from "../../ui/ReadySignal";
import { useAlive } from "../../ui/useAlive";

// The data of the dashboard's own tiles (B03): the portfolio series of the chosen network and period, and the
// overview of the core (wallet count, unpriced wallets, top wallets, steps of «Get started»). A later answer of an
// earlier question is dropped; «Refresh balances» refreshes through the wallets service and reads both again.

export type Read<T> = { kind: "loading" } | { kind: "error" } | { kind: "ready"; value: T };

/** The menu's «All networks»: the core's series of every network (`null`). */
export const ALL_NETWORKS = "all";

/** Reads `ask` again whenever `key` changes; only the answer to the latest question is kept. */
function useLatestRead<T>(ask: (() => Promise<T>) | undefined, key: string): Read<T> {
  const alive = useAlive();
  const asked = useRef(0);
  const [state, setState] = useState<Read<T>>({ kind: "loading" });
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` names the question; `ask` is new each render.
  useEffect(() => {
    if (!ask) return;
    const mine = ++asked.current;
    // The last answer stays on the screen while the next one comes (no flash between periods).
    setState((last) => (last.kind === "ready" ? last : { kind: "loading" }));
    const keep = (next: Read<T>) => alive.current && mine === asked.current && setState(next);
    ask().then(
      (value) => keep({ kind: "ready", value }),
      () => keep({ kind: "error" }),
    );
  }, [key]);
  return state;
}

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
  const reload = useCallback(() => {
    retryChart();
    retryOverview();
  }, [retryChart, retryOverview]);
  const { busy, refresh } = useRefresh(reload);
  // The reference's loading state never answers: it is shot as it stands.
  const still = useService("dev")?.state === "loading";
  const loading = chart.kind === "loading" || overview.kind === "loading";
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
  };
}
