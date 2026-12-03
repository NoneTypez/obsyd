import { useCallback, useEffect, useState } from "react";
import type { LogEventsPage } from "../../core/log-service";
import type { AssetQuote } from "../../core/portfolio-service";
import type { FuturesPosition } from "../../core/positions-service";
import type { ProjectRow } from "../../core/projects-service";
import type { RunRow } from "../../core/runs-service";
import { useService } from "../../core/services";
import { type Read, useLatestRead } from "./latest-read";

// The reads of the tiles of B04, one each, so a refusal of one leaves the others standing: quotes (D03), the runs
// (RN02) for the current work, the projects (J01) for their progress, the journal's newest lines (L01) and the
// futures positions, which only the stub core serves (ADR 0106). Runs and lines are read again when the core says
// they changed.

export interface TileData {
  quotes: Read<AssetQuote[]>;
  runs: Read<RunRow[]>;
  projects: Read<ProjectRow[]>;
  log: Read<LogEventsPage>;
  positions: Read<FuturesPosition[]>;
  retryQuotes: () => void;
  retryRuns: () => void;
  retryProjects: () => void;
  retryLog: () => void;
  /** Whether a read of a service that exists still waits (the screen is not ready). */
  loading: boolean;
}

const NONE: Read<FuturesPosition[]> = { kind: "ready", value: [] };

function useRound(): [number, () => void] {
  const [round, setRound] = useState(0);
  return [round, useCallback(() => setRound((n) => n + 1), [])];
}

export function useTileData(refreshed: number): TileData {
  const portfolio = useService("portfolio");
  const runs = useService("runs");
  const projects = useService("projects");
  const log = useService("log");
  const positions = useService("positions");
  const [quotesRound, retryQuotes] = useRound();
  const [runsRound, retryRuns] = useRound();
  const [projectsRound, retryProjects] = useRound();
  const [logRound, retryLog] = useRound();
  useEffect(() => runs?.onChange(() => retryRuns()), [runs, retryRuns]);
  useEffect(() => runs?.onLog(() => retryLog()), [runs, retryLog]);
  const reads = {
    quotes: useLatestRead(portfolio && (() => portfolio.quotes()), `${quotesRound} ${refreshed}`),
    runs: useLatestRead(runs && (() => runs.list()), `${runsRound}`),
    projects: useLatestRead(projects && (() => projects.list()), `${projectsRound} ${refreshed}`),
    log: useLatestRead(log && (() => log.events({})), `${logRound} ${refreshed}`),
  };
  const positionsRead = useLatestRead(positions && (() => positions.list()), "positions");
  const waiting = [
    [portfolio, reads.quotes],
    [runs, reads.runs],
    [projects, reads.projects],
    [log, reads.log],
    [positions, positionsRead],
  ] as const;
  return {
    ...reads,
    positions: positions ? positionsRead : NONE,
    retryQuotes,
    retryRuns,
    retryProjects,
    retryLog,
    loading: waiting.some(([service, read]) => service !== undefined && read.kind === "loading"),
  };
}
