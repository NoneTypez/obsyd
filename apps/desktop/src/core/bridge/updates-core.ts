import { commands, events } from "../bindings";
import type { UpdatesService } from "../updates-service";

function listen<T>(
  event: { listen: (handler: (event: { payload: T }) => void) => Promise<() => void> },
  listener: (payload: T) => void,
): () => void {
  const listening = event.listen((received) => listener(received.payload));
  return () => {
    void listening.then((stop) => stop());
  };
}

/** The updates of the Rust core (U01): the window never reaches the releases list itself. */
export function updatesCore(): UpdatesService {
  return {
    status: () => commands.updateStatus(),
    check: () => commands.checkUpdate(),
    install: () => commands.installUpdate(),
    onStatus: (listener) =>
      listen(events.updateStatusChanged, (payload) => listener(payload.status)),
    onProgress: (listener) => listen(events.updateProgress, (payload) => listener(payload.percent)),
  };
}
