import type { RunControlError, RunRow_Serialize, RunState } from "./bindings";

export type { RunControlError, RunState };

/** One run of a project (RN02): names, status, the exact tally against its limits, its times and targets. */
export type RunRow = RunRow_Serialize;

/** The statuses of a run that goes on; every other one is history. */
export const GOING: readonly RunState[] = ["running", "paused"];

/**
 * The runs of the vault (RN-01, RN02, ADR 0086): the list of the runs of projects, pause and resume under the same
 * permit (no confirmation), and every change of a run's status — its id and new status only.
 */
export interface RunsService {
  list: () => Promise<RunRow[]>;
  pause: (runId: string) => Promise<null>;
  resume: (runId: string) => Promise<null>;
  /** Hears every change of a run's status; returns the way to stop hearing. */
  onChange: (listener: (runId: string, status: RunState) => void) => () => void;
}
