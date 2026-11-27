import { commands, events } from "../bindings";
import type { RunsService } from "../runs-service";

/** The runs of the Rust core (RN02, RN03): the list, pause, resume, a new run and the `RunsChanged` event. */
export function runsCore(): RunsService {
  return {
    list: () => commands.listRuns(),
    pause: (runId) => commands.pauseRun(runId),
    resume: (runId) => commands.resumeRun(runId),
    options: () => commands.newRunOptions(),
    plan: (request) => commands.planRun(request),
    start: (request, limits, typed) => commands.startRun({ request, limits, typed }),
    like: (runId) => commands.runLike(runId),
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
