import type {
  AuditAccount,
  AuditAction,
  AuditObject_Serialize,
  AuditPage_Serialize,
  AuditResult,
  AuditRow_Serialize,
  AuditWallet_Serialize,
  AuditWhy,
  LogCounts,
  LogEventsPage_Serialize,
  LogFilters_Serialize,
  LogLevel,
  LogLine_Serialize,
  LogQuery_Deserialize,
  LogRunRef_Serialize,
  LogSource,
  PermitRun_Serialize,
} from "./bindings";

export type { AuditAccount, AuditAction, AuditResult, AuditWhy, LogCounts, LogLevel, LogSource };

/** Which lines of the journal: one run, level and step, the order, and the place to go on from (L01). */
export type LogQuery = LogQuery_Deserialize;
/** One line of the journal: place, time, level, source, its run's names, step, catalog event, values, target. */
export type LogLine = LogLine_Serialize;
/** A page of the journal, oldest first, with the filter's count and whether lines are left past it. */
export type LogEventsPage = LogEventsPage_Serialize;
/** A run by its project and plugin names. */
export type LogRunRef = LogRunRef_Serialize;
/** The runs and steps the filters offer. */
export type LogFilters = LogFilters_Serialize;
/** One sensitive action of the audit: its kind, its object by what its ids stand for today, its result. */
export type AuditRow = AuditRow_Serialize;
export type AuditObject = AuditObject_Serialize;
export type AuditWallet = AuditWallet_Serialize;
export type PermitRun = PermitRun_Serialize;
/** A page of the audit, newest first. */
export type AuditPage = AuditPage_Serialize;

/**
 * The journal of the vault (L01, ADR 0094): the lines of every run of a project at once, filtered by the core and
 * read by pages; the audit of sensitive actions; the errors newer than the place the person last saw.
 */
export interface LogService {
  events: (query: LogQuery) => Promise<LogEventsPage>;
  /** The counts of the tabs and the unread errors of one run, or of all. */
  counts: (run: string | null) => Promise<LogCounts>;
  filters: () => Promise<LogFilters>;
  /** A page of the audit: the newest, or the records before a place. */
  audit: (before: number | null) => Promise<AuditPage>;
  /** The person saw the lines up to `seq` (on leaving the journal); the place only moves forward. */
  markSeen: (seq: number) => Promise<null>;
  /** Hears that some run's log has a new line, or that the place seen moved; returns the way to stop hearing. */
  onChange: (listener: () => void) => () => void;
}
