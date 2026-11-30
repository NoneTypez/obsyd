import { commands, events } from "../bindings";
import type { LogService } from "../log-service";

/** The journal of the Rust core (L01): its reads, the place seen and `RunLogged` of every run. */
export function logCore(): LogService {
  const seen = new Set<() => void>();
  return {
    events: (query) => commands.logEvents(query),
    counts: (run) => commands.logCounts(run),
    filters: () => commands.logFilters(),
    audit: (before) => commands.auditLog({ before }),
    markSeen: async (seq) => {
      const done = await commands.markLogSeen(seq);
      for (const listener of seen) listener();
      return done;
    },
    onChange: (listener) => {
      seen.add(listener);
      const listening = events.runLogged.listen(() => listener());
      return () => {
        seen.delete(listener);
        void listening.then((stop) => stop());
      };
    },
  };
}
