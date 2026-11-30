import { useCallback, useEffect, useRef, useState } from "react";
import type { LogEventsPage, LogLine, LogQuery, LogService } from "../../../core/log-service";
import { useAlive } from "../../../ui/useAlive";

/** Which lines the tab asks for: the core filters and orders them. */
export interface EventsFilter {
  run: string | null;
  level: LogQuery["level"];
  step: string | null;
  oldestFirst: boolean;
}

export type EventsLoad =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "ready"; lines: LogLine[]; total: number; more: boolean };

const queryOf = (
  filter: EventsFilter,
  place: { before?: number; after?: number } = {},
): LogQuery => ({
  run: filter.run,
  level: filter.level ?? null,
  step: filter.step,
  oldestFirst: filter.oldestFirst,
  before: place.before ?? null,
  after: place.after ?? null,
});

/** Lines oldest first without the ones already held. */
function merge(held: LogLine[], page: LogLine[]): LogLine[] {
  const seen = new Set(held.map((line) => line.seq));
  return [...held, ...page.filter((line) => !seen.has(line.seq))].sort((a, b) => a.seq - b.seq);
}

/**
 * The lines of the «Runs» tab (L01): the first page of the filter; «Load more» goes on past the page in the order
 * shown; a new line of any run (`RunLogged`) is read after the newest held, when the newest are on screen.
 * `onRead` hears the newest place read, which the page marks seen on leaving.
 */
export function useRunEvents(
  service: LogService | undefined,
  filter: EventsFilter,
  onRead: (seq: number) => void,
) {
  const [load, setLoad] = useState<EventsLoad>({ kind: "loading" });
  const held = useRef<LogLine[]>([]);
  const alive = useAlive();
  const apply = useCallback(
    (page: LogEventsPage, more: boolean) => {
      if (!alive.current) return;
      held.current = merge(held.current, page.lines);
      const newest = held.current[held.current.length - 1]?.seq;
      if (newest !== undefined) onRead(newest);
      setLoad({ kind: "ready", lines: held.current, total: page.total, more });
    },
    [onRead],
  );
  const { run, level, step, oldestFirst } = filter;
  const read = useCallback(() => {
    if (!service) return;
    held.current = [];
    setLoad({ kind: "loading" });
    service.events(queryOf({ run, level, step, oldestFirst })).then(
      (page) => apply(page, page.more),
      () => alive.current && setLoad({ kind: "error" }),
    );
  }, [service, run, level, step, oldestFirst, apply]);
  useEffect(read, [read]);
  const more = load.kind === "ready" && load.more;
  const loadMore = useCallback(() => {
    if (!service || !more) return;
    const lines = held.current;
    const place = oldestFirst
      ? { after: lines[lines.length - 1]?.seq ?? 0 }
      : { before: lines[0]?.seq ?? 0 };
    service.events(queryOf({ run, level, step, oldestFirst }, place)).then(
      (page) => apply(page, page.more),
      () => undefined,
    );
  }, [service, more, run, level, step, oldestFirst, apply]);
  useNewLines(service, { run, level, step, oldestFirst }, more, held, apply);
  return { load, retry: read, loadMore };
}

/** A new line of any run: the lines after the newest held (all, when none is), unless older-first lines are left. */
function useNewLines(
  service: LogService | undefined,
  filter: EventsFilter,
  more: boolean,
  held: React.RefObject<LogLine[]>,
  apply: (page: LogEventsPage, more: boolean) => void,
) {
  const { run, level, step, oldestFirst } = filter;
  useEffect(() => {
    if (!service || (oldestFirst && more)) return;
    return service.onChange(() => {
      const newest = held.current[held.current.length - 1]?.seq;
      const place = newest === undefined ? {} : { after: newest };
      service.events(queryOf({ run, level, step, oldestFirst }, place)).then(
        (page) => apply(page, more),
        () => undefined,
      );
    });
  }, [service, run, level, step, oldestFirst, more, held, apply]);
}
