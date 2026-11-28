import { useCallback, useEffect, useRef, useState } from "react";
import type { RunLogLine, RunsService } from "../../../core/runs-service";
import { useAlive } from "../../../ui/useAlive";

/** Lines kept in the card: the newest; older ones come back when the person scrolls up. */
const KEEP = 1000;

/**
 * The live log of a run (criterion 1): the newest page first, then only the lines after the newest place read, on
 * each event of the core, appended to the ones shown (a line already shown is never drawn again); older pages when
 * the person scrolls to the top.
 */
export function useRunLog(service: RunsService | undefined, runId: string) {
  const [lines, setLines] = useState<RunLogLine[]>([]);
  const [more, setMore] = useState(false);
  const places = useRef<{ oldest: number | null; newest: number | null }>({
    oldest: null,
    newest: null,
  });
  const busy = useRef({ reading: false, again: false });
  const alive = useAlive();
  const append = useCallback((page: RunLogLine[]) => {
    setLines((shown) => {
      const last = shown[shown.length - 1]?.seq ?? 0;
      const fresh = page.filter((line) => line.seq > last);
      return fresh.length ? [...shown, ...fresh].slice(-KEEP) : shown;
    });
  }, []);
  const readNewer = useCallback(async () => {
    if (!service) return;
    if (busy.current.reading) {
      busy.current.again = true;
      return;
    }
    busy.current.reading = true;
    try {
      do {
        busy.current.again = false;
        const newest = places.current.newest;
        const page = await service.log(runId, newest === null ? {} : { after: newest });
        if (!alive.current) return;
        if (newest === null) {
          places.current.oldest = page.oldest;
          setMore(page.more);
        }
        places.current.newest = page.newest ?? newest;
        append(page.lines);
      } while (busy.current.again);
    } catch {
      // The card's own read says when the run cannot be read; the log keeps what it shows.
    } finally {
      busy.current.reading = false;
    }
  }, [service, runId, append]);
  useEffect(() => {
    void readNewer();
    return service?.onLog((id) => {
      if (id === runId) void readNewer();
    });
  }, [service, runId, readNewer]);
  const readOlder = useCallback(async () => {
    const oldest = places.current.oldest;
    if (!service || oldest === null || !more) return;
    try {
      const page = await service.log(runId, { before: oldest });
      if (!alive.current) return;
      places.current.oldest = page.oldest ?? oldest;
      setMore(page.more);
      setLines((shown) => [
        ...page.lines.filter((l) => l.seq < (shown[0]?.seq ?? Infinity)),
        ...shown,
      ]);
    } catch {
      setMore(false);
    }
  }, [service, runId, more]);
  return { lines, more, readOlder };
}
