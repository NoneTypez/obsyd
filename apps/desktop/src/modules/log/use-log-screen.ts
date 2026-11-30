import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import type { LogCounts, LogLevel, LogLine } from "../../core/log-service";
import { useService } from "../../core/services";
import { useAlive } from "../../ui/useAlive";

export type LogTab = "runs" | "audit";

/** The counts of the tabs and of the unread errors of the run filter, read again on every change. */
function useCounts(run: string | null) {
  const service = useService("log");
  const [counts, setCounts] = useState<LogCounts | undefined>(undefined);
  const alive = useAlive();
  useEffect(() => {
    if (!service) return;
    const read = () =>
      service.counts(run).then(
        (answer) => alive.current && setCounts(answer),
        () => undefined,
      );
    void read();
    return service.onChange(() => void read());
  }, [service, run]);
  return counts;
}

/**
 * The journal's state (L01): the tab, the filters of the «Runs» tab (a reference state opens with its own), the
 * counts, and the place seen: the newest line read is marked seen when the person leaves the journal, so the «New»
 * pills and the rail's counter stand for the whole visit.
 */
export function useLogScreen() {
  const service = useService("log");
  const preset = useService("dev")?.log;
  // «Open in log» of a run (RN02, RN04) opens the journal on that run's lines.
  const opened = (useLocation().state as { run?: unknown } | null)?.run;
  const [tab, setTab] = useState<LogTab>(preset?.tab ?? "runs");
  const [level, setLevel] = useState<LogLevel | null>(preset?.level ?? null);
  const [run, setRun] = useState<string | null>(
    typeof opened === "string" ? opened : (preset?.run ?? null),
  );
  const [step, setStep] = useState<string | null>(null);
  const [oldestFirst, setOldestFirst] = useState(preset?.oldestFirst ?? false);
  const [query, setQuery] = useState("");
  // The line whose details stand open (L02); a reference state names one.
  const [event, setEvent] = useState<LogLine | null>(null);
  const counts = useCounts(run);
  const newest = useRef(0);
  const onRead = useCallback((seq: number) => {
    newest.current = Math.max(newest.current, seq);
  }, []);
  useEffect(
    () => () => {
      if (service && newest.current > 0)
        void service.markSeen(newest.current).catch(() => undefined);
    },
    [service],
  );
  return {
    service,
    tab,
    setTab,
    counts,
    onRead,
    query,
    setQuery,
    filter: { run, level, step, oldestFirst },
    setLevel,
    setRun,
    setStep,
    toggleOrder: () => setOldestFirst((value) => !value),
    event,
    openEvent: setEvent,
    closeEvent: () => setEvent(null),
    presetEvent: preset?.event ?? null,
    exporting: preset?.exporting,
  };
}
