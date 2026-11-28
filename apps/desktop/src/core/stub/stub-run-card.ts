import type { FollowUpWhich, GoingRun, RunDetail, RunRow, RunsService } from "../runs-service";
import type { ScreenSelection } from "./dev-params";
import { DEMO_RUN_STATES, type DemoRunState, demoRunDetail, demoRunLog } from "./run-detail-demo";

/** How the run card opens in a reference state: which dialog stands open. */
export interface RunCardPreset {
  dialog?: "stop" | "retry";
}

export function runCardPreset(dev: ScreenSelection): RunCardPreset | undefined {
  if (dev.screen !== "run") return undefined;
  if (dev.overlay === "run-stop") return { dialog: "stop" };
  if (dev.overlay === "run-retry") return { dialog: "retry" };
  return {};
}

/** The reference state of the card (`loading` and `error` show the running run's head). */
function stateOf(dev: ScreenSelection): DemoRunState {
  return DEMO_RUN_STATES.find((known) => known === dev.state) ?? "running";
}

/** The reference run as a row of the list, so the card's head stands in every state. */
export function cardRow(detail: RunDetail): RunRow {
  return {
    id: detail.id,
    project: detail.project,
    plugin: detail.plugin,
    status: detail.status,
    actions: detail.actions,
    spent: detail.spent,
    limit: detail.limit,
    startedAt: detail.approvedAt,
    finishedAt: detail.finishedAt,
    deadline: detail.deadline,
    targets: {
      total: detail.targets.length,
      failed: detail.targets.filter((t) => t.status === "failed").length,
      stopped: detail.targets.filter((t) => t.status === "stopped").length,
    },
  };
}

type CardService = Pick<
  RunsService,
  "detail" | "log" | "stop" | "retryFailed" | "followUp" | "going" | "onLog"
>;

/**
 * The stand-in run card: the reference run of the state (the reference «now» is this moment); its read never
 * answers in the loading state and is refused in the error state. Stop and «Retry failed» change it in memory and
 * tell the log's listeners; a follow-up answers a new run id.
 */
export function createStubRunCard(
  dev: ScreenSelection,
  tell: (row: RunRow) => void,
): { service: CardService; row: RunRow } {
  const state = stateOf(dev);
  let detail = demoRunDetail(state, Date.now());
  const lines = demoRunLog(state);
  const listeners = new Set<(runId: string) => void>();
  const changed = () => {
    tell(cardRow(detail));
    for (const listener of listeners) listener(detail.id);
  };
  const service: CardService = {
    detail: () => {
      if (dev.state === "loading") return new Promise<RunDetail>(() => undefined);
      if (dev.state === "error") return Promise.reject({ kind: "Storage" });
      return Promise.resolve(detail);
    },
    log: (_runId, cursor) =>
      Promise.resolve({
        lines: cursor.after === undefined && cursor.before === undefined ? lines : [],
        oldest: lines[0]?.seq ?? null,
        newest: lines[lines.length - 1]?.seq ?? null,
        more: false,
      }),
    stop: () => {
      detail = { ...detail, status: "stopped", finishedAt: new Date().toISOString() };
      changed();
      return Promise.resolve(null);
    },
    retryFailed: () => {
      const count = detail.targets.filter((t) => t.status === "failed").length;
      detail = {
        ...detail,
        targets: detail.targets.map((t) =>
          t.status === "failed" ? { ...t, status: "queued", error: null } : t,
        ),
      };
      changed();
      return Promise.resolve(count);
    },
    followUp: (_runId: string, _which: FollowUpWhich, _typed: number) =>
      Promise.resolve("r-follow"),
    going: () => Promise.resolve([] as GoingRun[]),
    onLog: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return { service, row: cardRow(detail) };
}
