import type {
  DryOutcome,
  DryRunReport_Serialize,
  DryTarget_Serialize,
  FollowUpWhich,
  GoingRunRow_Serialize,
  ItemState,
  LimitKind,
  LogLevel,
  LogVar,
  PlannedTarget,
  RunControlError,
  RunDetail_Serialize,
  RunDraft_Serialize,
  RunGroupOption,
  RunLimitsInput_Deserialize,
  RunLogLine_Serialize,
  RunLogPage_Serialize,
  RunOptions,
  RunPlan,
  RunPluginOption,
  RunProjectOption,
  RunRequest_Deserialize,
  RunRow_Serialize,
  RunState,
  RunTargetRow_Serialize,
  SkippedTarget,
  StartRunError,
  TargetSkip,
  TargetsOn,
} from "./bindings";
import type { Lang } from "./i18n/lang";

export type {
  DryOutcome,
  FollowUpWhich,
  ItemState,
  LimitKind,
  LogLevel,
  LogVar,
  PlannedTarget,
  RunControlError,
  RunGroupOption,
  RunOptions,
  RunPlan,
  RunPluginOption,
  RunProjectOption,
  RunState,
  SkippedTarget,
  StartRunError,
  TargetSkip,
  TargetsOn,
};

/** The choices of a new run (RN03): project, plugin, profiles or pool wallets, a group, how many. */
export type RunRequest = RunRequest_Deserialize;
/** The three limits as typed: the spend as plain decimal text in USD, the actions, the hours. */
export type RunLimitsInput = RunLimitsInput_Deserialize;
/** «New run like this»: the project, the plugin and the limits of a run. */
export type RunDraft = RunDraft_Serialize;

/** The trial of a new run (RN03b): each target's exact estimate and outcome, the totals, how far it is. */
export type DryRunReport = DryRunReport_Serialize;
/** One target of the trial, by its public address. */
export type DryTarget = DryTarget_Serialize;

/** One run of a project (RN02): names, status, the exact tally against its limits, its times and targets. */
export type RunRow = RunRow_Serialize;

/** A run of a project for its card (RN04): names, status, why it stopped, the tally against its limits, its targets. */
export type RunDetail = RunDetail_Serialize;
/** One target of a run: its name, status, steps finished, attempts and error word. */
export type RunTargetRow = RunTargetRow_Serialize;
/** One line of a run's live log: its place, time, level, step, catalog event, values and target name. */
export type RunLogLine = RunLogLine_Serialize;
/** A page of a run's log, oldest first, with the places read and whether older lines are left. */
export type RunLogPage = RunLogPage_Serialize;
/** A run of a project that goes on, read from the core's memory (also while the vault is locked). */
export type GoingRun = GoingRunRow_Serialize;
/** Which page of a log to read: the newest, the lines before a place or after one. */
export type LogCursor = { before?: number; after?: number };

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
  /** The projects, the task plugins (a disabled one cannot be chosen) and the groups of a new run (RN03). */
  options: () => Promise<RunOptions>;
  /** The targets of a new run and the skipped ones with their reason. */
  plan: (request: RunRequest) => Promise<RunPlan>;
  /** «Start run»: the typed number of targets confirms (ADR 0020); the run's id. */
  start: (request: RunRequest, limits: RunLimitsInput, typed: number) => Promise<string>;
  /** «New run like this». */
  like: (runId: string) => Promise<RunDraft>;
  /** The trial of the plan (RN03b): nothing is signed or sent; the trial's id. A newer trial replaces an older. */
  dryRun: (request: RunRequest) => Promise<string>;
  dryReport: (trialId: string) => Promise<DryRunReport>;
  /** «Back» or leaving the preview stops the trial. */
  cancelDry: (trialId: string) => Promise<null>;
  /** Hears how many targets of a trial are through; returns the way to stop hearing. */
  onDryProgress: (listener: (trialId: string) => void) => () => void;
  /** The card of a run of a project (RN04). */
  detail: (runId: string) => Promise<RunDetail>;
  /** A page of the run's live log. */
  log: (runId: string, cursor: LogCursor) => Promise<RunLogPage>;
  /** «Stop run» after its confirmation: the run ends now. */
  stop: (runId: string) => Promise<null>;
  /** «Retry failed» of a run that goes on: its failed targets run again within the same limits; how many. */
  retryFailed: (runId: string) => Promise<number>;
  /** «Retry failed» or «Run the rest» of an ended run: a new run, the typed number of its targets confirms. */
  followUp: (runId: string, which: FollowUpWhich, typed: number) => Promise<string>;
  /** The runs of projects that go on, for the rail and the auto-lock screen. */
  going: () => Promise<GoingRun[]>;
  /** Hears that a run's log has a new line; returns the way to stop hearing. */
  onLog: (listener: (runId: string) => void) => () => void;
  /** The window's language for the core's system notifications of run ends (RN05); the stub core has none. */
  setNoticeLanguage?: (lang: Lang) => Promise<void>;
}
