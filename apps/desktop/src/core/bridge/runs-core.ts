import { commands, events } from "../bindings";
import type { RunsService } from "../runs-service";

/** The runs of the Rust core (RN02, RN03, RN03b): the list, pause, resume, a new run, its trial and their events. */
export function runsCore(): RunsService {
  return {
    list: () => commands.listRuns(),
    pause: (runId) => commands.pauseRun(runId),
    resume: (runId) => commands.resumeRun(runId),
    options: () => commands.newRunOptions(),
    plan: (request) => commands.planRun(request),
    start: (request, limits, typed) => commands.startRun({ request, limits, typed }),
    like: (runId) => commands.runLike(runId),
    dryRun: (request) => commands.dryRun(request),
    dryReport: (trialId) => commands.dryRunReport(trialId),
    cancelDry: (trialId) => commands.cancelDryRun(trialId),
    onDryProgress: (listener) => {
      const listening = events.dryRunProgress.listen((event) => listener(event.payload.trialId));
      return () => {
        void listening.then((stop) => stop());
      };
    },
    detail: (runId) => commands.runDetail(runId),
    log: (runId, cursor) =>
      commands.runLog({ runId, before: cursor.before ?? null, after: cursor.after ?? null }),
    stop: (runId) => commands.stopRun(runId),
    retryFailed: (runId) => commands.retryFailedItems(runId),
    followUp: (runId, which, typed) => commands.followUpRun({ runId, which, typed }),
    going: () => commands.goingRuns(),
    setNoticeLanguage: (lang) => commands.setNoticeLanguage(lang),
    onLog: (listener) => {
      const listening = events.runLogged.listen((event) => listener(event.payload.runId));
      return () => {
        void listening.then((stop) => stop());
      };
    },
    onChange: (listener) => {
      const listening = events.runsChanged.listen((event) =>
        listener(event.payload.runId, event.payload.status),
      );
      return () => {
        void listening.then((stop) => stop());
      };
    },
  };
}
