import { commands, events } from "../bindings";
import type { RunsService } from "../runs-service";

/** The runs of the Rust core (RN02): the list, pause, resume and the `RunsChanged` event. */
export function runsCore(): RunsService {
  return {
    list: () => commands.listRuns(),
    pause: (runId) => commands.pauseRun(runId),
    resume: (runId) => commands.resumeRun(runId),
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
