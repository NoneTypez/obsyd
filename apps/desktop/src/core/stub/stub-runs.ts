import type { RunRow, RunState, RunsService } from "../runs-service";
import { GOING } from "../runs-service";
import type { ScreenSelection } from "./dev-params";
import { type DemoRunList, demoActive, demoHistory } from "./runs-demo";
import { dashboardState, runsGoOn, tileRead } from "./stub-dashboard-tiles";
import { createStubRunCard } from "./stub-run-card";
import { stubNewRun } from "./stub-run-new";

export type RunFilter = "all" | "done" | "stopped" | "failed";
const FILTERS: readonly RunFilter[] = ["all", "done", "stopped", "failed"];
// The reference names its sort columns `run`, `acts`, `spent`, `start` and `dur`; the table calls them so.
const COLUMNS = ["run", "acts", "spent", "start", "dur"];
// The prototype opens the row menu of its first history run when no target is given.
const MENU_TARGET = "h1";

/** How the runs screen opens in a reference state: the history filter, the sort, a row menu held open. */
export interface RunsPreset {
  filter: RunFilter;
  sort?: { id: string; desc: boolean };
  menuOpen?: string;
}

export function runsPreset(dev: ScreenSelection): RunsPreset | undefined {
  if (dev.screen !== "runs") return undefined;
  const filter = FILTERS.find((known) => known === dev.extra.group) ?? "all";
  const preset: RunsPreset = { filter };
  const by = dev.extra.by ?? "";
  if (COLUMNS.includes(by) && (dev.extra.sort === "asc" || dev.extra.sort === "desc")) {
    preset.sort = { id: by, desc: dev.extra.sort === "desc" };
  }
  if (dev.overlay === "run-menu") preset.menuOpen = dev.extra.target ?? MENU_TARGET;
  return preset;
}

function listOf(dev: ScreenSelection): RunRow[] {
  const dash = dashboardState(dev);
  if (dash !== undefined)
    return [...(runsGoOn(dash) ? demoActive(Date.now()) : []), ...demoHistory("normal")];
  const state = dev.screen === "run" ? "normal" : dev.state;
  if (state === "empty") return [];
  const list: DemoRunList = state === "many" || state === "long" ? state : "normal";
  const active = state === "idle" ? [] : demoActive(Date.now());
  return [...active, ...demoHistory(list)];
}

/** The two endings the reference shows as toasts (`run-toasts`): its running claim is done, its form run failed. */
const TOASTS: [string, RunState][] = [
  ["r1", "done"],
  ["h6", "failed"],
];

/**
 * The stand-in runs: the demo list of the state; its read never answers in the loading state and is refused in
 * the error state. Pause and resume change a run in memory and tell every listener, as the core's event does.
 */
export function createStubRuns(dev: ScreenSelection): RunsService {
  let rows = listOf(dev);
  const listeners = new Set<(runId: string, status: RunState) => void>();
  const tell = (runId: string, status: RunState) => {
    for (const listener of listeners) listener(runId, status);
  };
  const move = async (runId: string, from: RunState, to: RunState) => {
    const row = rows.find((r) => r.id === runId);
    if (!row) throw { kind: "UnknownRun" };
    if (!GOING.includes(row.status)) throw { kind: "Ended" };
    if (row.status !== from) throw { kind: from === "running" ? "Paused" : "NotPaused" };
    rows = rows.map((r) => (r.id === runId ? { ...r, status: to } : r));
    tell(runId, to);
    return null;
  };
  const fresh = stubNewRun(dev, (row) => {
    rows = [row, ...rows];
    tell(row.id, row.status);
  });
  const card = createStubRunCard(dev, (row) => {
    rows = rows.map((r) => (r.id === row.id ? row : r));
    tell(row.id, row.status);
  });
  if (dev.screen === "run") rows = [card.row, ...rows.filter((r) => r.id !== card.row.id)];
  return {
    ...fresh,
    ...card.service,
    list: () => {
      const dash = dashboardState(dev);
      if (dash !== undefined) return tileRead(dash, () => rows);
      // On the run card the list answers in every state: only the card's own read loads or fails.
      if (dev.screen !== "run" && dev.state === "loading")
        return new Promise<RunRow[]>(() => undefined);
      if (dev.screen !== "run" && dev.state === "error") return Promise.reject("Storage");
      return Promise.resolve(rows);
    },
    pause: (runId) => move(runId, "running", "paused"),
    resume: (runId) => move(runId, "paused", "running"),
    onChange: (listener) => {
      listeners.add(listener);
      if (dev.screen === "runs" && dev.overlay === "run-toasts") {
        setTimeout(() => {
          for (const [runId, status] of TOASTS) {
            if (listeners.has(listener)) listener(runId, status);
          }
        }, 0);
      }
      return () => listeners.delete(listener);
    },
  };
}
