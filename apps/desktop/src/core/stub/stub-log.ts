import type {
  AuditPage,
  LogEventsPage,
  LogLevel,
  LogLine,
  LogQuery,
  LogService,
} from "../log-service";
import { AUDIT_MANY_TOTAL, demoAudit } from "./audit-demo";
import type { ScreenSelection } from "./dev-params";
import { type ExportPreset, exportPreset } from "./export-presets";
import { DEMO_LOG_RUNS, demoLog, demoLogSeq, LOG_MANY_TOTAL, type LogSize } from "./log-demo";
import { dashboardLog, dashboardState, tileRead } from "./stub-dashboard-tiles";

const LEVELS: readonly LogLevel[] = ["info", "warn", "error"];
/** The steps the reference's filter offers. */
const STEPS = ["run", "check", "claim", "daily", "limit", "sign"];
const PAGE = 400;

/**
 * How the journal opens in a reference state: its tab, the level filter, the order, the run filter, and the line
 * whose details stand open (`overlay=log-event&target=<prototype id>`, L02).
 */
export interface LogPreset {
  tab: "runs" | "audit";
  level: LogLevel | null;
  oldestFirst: boolean;
  run: string | null;
  event: number | null;
  /** The export dialog of the journal in a reference state (`overlay=log-export*`). */
  exporting: ExportPreset | undefined;
}

export function logPreset(dev: ScreenSelection): LogPreset | undefined {
  if (dev.screen !== "log") return undefined;
  return {
    tab: dev.extra.tab === "audit" ? "audit" : "runs",
    level: LEVELS.find((level) => level === dev.extra.group) ?? null,
    oldestFirst: dev.extra.sort === "asc",
    run: dev.extra.run ?? null,
    event:
      dev.overlay === "log-event"
        ? demoLogSeq(sizeOf(dev.state), dev.extra.target ?? "r1-5")
        : null,
    exporting: dev.overlay?.startsWith("log-export") ? exportPreset(dev) : undefined,
  };
}

const never = <T>() => new Promise<T>(() => undefined);

function sizeOf(state: string | undefined): LogSize {
  return state === "many" || state === "long" ? state : "normal";
}

function matches(line: LogLine, query: Pick<LogQuery, "run" | "level" | "step">): boolean {
  if (query.run && line.run?.id !== query.run) return false;
  if (query.level && line.level !== query.level) return false;
  return !query.step || line.step === query.step;
}

/** A page as the core reads it: the newest or oldest `PAGE`, or those before or after a place; oldest first. */
function pageOf(lines: LogLine[], query: LogQuery, total: number): LogEventsPage {
  const shown = lines.filter((line) => matches(line, query)).sort((a, b) => a.seq - b.seq);
  let page: LogLine[];
  if (query.after != null) page = shown.filter((l) => l.seq > (query.after ?? 0)).slice(0, PAGE);
  else if (query.before != null)
    page = shown.filter((l) => l.seq < (query.before ?? 0)).slice(-PAGE);
  else page = query.oldestFirst ? shown.slice(0, PAGE) : shown.slice(-PAGE);
  const whole = !query.run && !query.level && !query.step;
  return {
    lines: page,
    total: whole ? total : shown.length,
    oldest: page[0]?.seq ?? null,
    newest: page[page.length - 1]?.seq ?? null,
    more:
      query.after == null && query.before == null && (whole ? total : shown.length) > page.length,
  };
}

/**
 * The stand-in journal: the reference's lines and audit of the state; its reads never answer in the loading state
 * and are refused in the error state. The place seen ends the unread errors in memory.
 */
export function createStubLog(dev: ScreenSelection): LogService {
  const size = sizeOf(dev.state);
  const empty = dev.state === "empty";
  let lines = empty ? [] : demoLog(size);
  const audit = empty ? [] : demoAudit(size === "many" ? "many" : "normal");
  const totals = {
    events: size === "many" ? LOG_MANY_TOTAL : lines.length,
    audit: size === "many" ? AUDIT_MANY_TOTAL : audit.length,
  };
  const listeners = new Set<() => void>();
  const read = <T>(answer: () => T): Promise<T> => {
    if (dev.state === "loading") return never();
    if (dev.state === "error") return Promise.reject({ kind: "Storage" });
    return Promise.resolve(answer());
  };
  const dash = dashboardState(dev);
  const tile = dash === undefined ? [] : dashboardLog(dash);
  return {
    // The dashboard's recent events (B04) are the reference tile's; the counts stay the journal's (the rail).
    events: (query) =>
      dash === undefined
        ? read(() => pageOf(lines, query, totals.events))
        : tileRead(dash, () => pageOf(tile, query, tile.length)),
    // The counts of the tabs answer in every state: the reference shows them while the lines load or fail.
    counts: (run) =>
      Promise.resolve().then(() => {
        const ofRun = lines.filter((line) => !run || line.run?.id === run);
        const events = run ? ofRun.length : totals.events;
        return { events, audit: totals.audit, unread: ofRun.filter((line) => line.unread).length };
      }),
    filters: () =>
      read(() => ({
        runs: empty
          ? []
          : DEMO_LOG_RUNS.map(
              (id) =>
                lines.find((line) => line.run?.id === id)?.run ?? { id, project: id, plugin: null },
            ),
        steps: empty ? [] : STEPS,
      })),
    audit: (before) =>
      read((): AuditPage => {
        const rows = audit.filter((row) => before == null || row.seq < before).slice(0, PAGE);
        const more = before == null && totals.audit > rows.length;
        return { rows, total: totals.audit, oldest: rows[rows.length - 1]?.seq ?? null, more };
      }),
    markSeen: async (seq) => {
      lines = lines.map((line) => (line.seq <= seq ? { ...line, unread: false } : line));
      for (const listener of listeners) listener();
      return null;
    },
    onChange: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
