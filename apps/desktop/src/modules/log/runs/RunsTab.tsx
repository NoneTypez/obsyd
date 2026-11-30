import { useEffect, useRef, useState } from "react";
import { useT } from "../../../core/i18n/I18nProvider";
import type { LogFilters, LogLevel, LogLine, LogService } from "../../../core/log-service";
import { useService } from "../../../core/services";
import { useReadyHold } from "../../../ui/ReadySignal";
import { Empty, Failed, Loading, More, type TabState } from "../LogStates";
import { EventsTable } from "./EventsTable";
import { findLines, shownOf } from "./events-view";
import { RunsTools } from "./RunsTools";
import { type EventsFilter, useRunEvents } from "./use-run-events";

/** The choices of the run and step filters, read once. */
function useFilters(service: LogService | undefined): LogFilters | undefined {
  const [filters, setFilters] = useState<LogFilters | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    service?.filters().then(
      (answer) => alive && setFilters(answer),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [service]);
  return filters;
}

/** Tells the page how the tab stands and keeps the screen not ready while it reads (a loading state aside). */
export function useTabState(state: TabState, onState: (state: TabState) => void) {
  const dev = useService("dev");
  useReadyHold(state === "loading" && dev?.state !== "loading");
  useEffect(() => onState(state), [state, onState]);
}

export interface RunsTabProps {
  service: LogService | undefined;
  filter: EventsFilter;
  query: string;
  onQuery: (query: string) => void;
  onLevel: (level: LogLevel | null) => void;
  onRun: (run: string | null) => void;
  onStep: (step: string | null) => void;
  onToggle: () => void;
  onRead: (seq: number) => void;
  onState: (state: TabState) => void;
  onOpen: (line: LogLine) => void;
  /** A reference state opens the details of this line once it is read. */
  openSeq?: number | null;
}

/** Opens the details of the line a reference state names, once, when it is among the lines read. */
function useOpenOnce(
  lines: LogLine[] | null,
  seq: number | null | undefined,
  open: (l: LogLine) => void,
) {
  const done = useRef(false);
  useEffect(() => {
    if (done.current || seq == null || !lines) return;
    const line = lines.find((l) => l.seq === seq);
    if (!line) return;
    done.current = true;
    open(line);
  }, [lines, seq, open]);
}

/**
 * «Runs»: the lines of every run of a project, newest first (LG-01). No tools while the lines load, fail or do not
 * exist yet; the search finds among the lines read («Load more» reads further).
 */
export function RunsTab(props: RunsTabProps) {
  const { t, lang } = useT();
  const { load, retry, loadMore } = useRunEvents(props.service, props.filter, props.onRead);
  const filters = useFilters(props.service);
  const filtered = props.filter.run || props.filter.level || props.filter.step;
  const state: TabState =
    load.kind === "ready" ? (load.total === 0 && !filtered ? "empty" : "ready") : load.kind;
  useTabState(state, props.onState);
  useOpenOnce(load.kind === "ready" ? load.lines : null, props.openSeq, props.onOpen);
  if (load.kind === "loading") return <Loading />;
  if (load.kind === "error") {
    return <Failed title={t("lg.error.title")} text={t("lg.error.text")} onRetry={retry} />;
  }
  if (state === "empty") {
    return <Empty icon="log" title={t("lg.empty.title")} text={t("lg.empty.text")} />;
  }
  const ordered = props.filter.oldestFirst ? load.lines : [...load.lines].reverse();
  const lines = findLines(ordered, props.query, t, lang);
  const shown = shownOf(load.lines.length, load.total, load.more, t, lang);
  return (
    <>
      <RunsTools
        query={props.query}
        onQuery={props.onQuery}
        level={props.filter.level ?? null}
        onLevel={props.onLevel}
        run={props.filter.run}
        onRun={props.onRun}
        step={props.filter.step}
        onStep={props.onStep}
        filters={filters}
      />
      {lines.length === 0 ? (
        <Empty icon="log" text={t("lg.filter.empty")} />
      ) : (
        <EventsTable
          lines={lines}
          oldestFirst={props.filter.oldestFirst}
          onToggle={props.onToggle}
          onOpen={props.onOpen}
          after={shown ? <More text={shown} onMore={loadMore} /> : undefined}
        />
      )}
    </>
  );
}
