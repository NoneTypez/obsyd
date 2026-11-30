//! The journal (L01, ADR 0094): the lines of every run of a project at once («Runs») and the sensitive actions of
//! the audit log («Audit»), read by pages; the errors newer than the place the person last saw are unread.

mod audit;
mod commands;
mod counts;
mod error;
mod events;

pub use audit::{
    AuditAccount, AuditAction, AuditObject, AuditPage, AuditRequest, AuditResult, AuditRow,
    AuditWallet, AuditWhy, PermitRun, audit_with,
};
pub use commands::{audit_log, log_counts, log_events, log_filters, mark_log_seen};
pub use counts::{LogCounts, LogFilters, LogRunRef, counts_with, filters_with, mark_seen_with};
pub use error::LogError;
pub use events::{LogEventsPage, LogLine, LogQuery, LogSource, events_with};

#[cfg(test)]
mod tests_audit;
#[cfg(test)]
mod tests_events;
