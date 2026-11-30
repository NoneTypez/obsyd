//! The counts of the journal's tabs, the unread errors (the rail and the flag of the «Runs» tab), the place the
//! person last saw (`app_settings`, only forward) and the choices of the run and step filters.

use serde::Serialize;
use specta::Type;

use super::LogError;
use super::audit::AUDIT_KINDS;
use crate::db::{Database, Journal, JournalFilter, Settings};
use crate::runs::CATALOG_KEYS;

/// The place (`rowid` of `run_events`) of the newest line the person saw on the journal.
const SEEN: &str = "log.seen";

/// A run by its names (the window shows «project · plugin»; `plugin` none when it was deleted).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LogRunRef {
    pub id: String,
    pub project: String,
    pub plugin: Option<String>,
}

/// The lines of the run filter (or all), the audit records and the unread errors of the run filter (or all).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LogCounts {
    pub events: u32,
    pub audit: u32,
    pub unread: u32,
}

/// The choices of the filters: the runs that have lines, newest first, and their steps.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LogFilters {
    pub runs: Vec<LogRunRef>,
    pub steps: Vec<String>,
}

pub(super) fn seen(database: &Database) -> Result<i64, LogError> {
    let stored = Settings::new(database.clone()).get(SEEN)?;
    Ok(stored.and_then(|text| text.parse().ok()).unwrap_or(0))
}

pub fn counts_with(database: &Database, run: Option<&str>) -> Result<LogCounts, LogError> {
    let journal = Journal::new(database.clone());
    let filter = JournalFilter {
        keys: &CATALOG_KEYS,
        run,
        level: None,
        step: None,
    };
    Ok(LogCounts {
        events: journal.count(&filter)?,
        audit: journal.audit_count(&AUDIT_KINDS)?,
        unread: journal.unread(&filter, seen(database)?)?,
    })
}

/// The person saw the lines up to `seq`; an earlier place keeps the later one.
pub fn mark_seen_with(database: &Database, seq: u32) -> Result<(), LogError> {
    if i64::from(seq) > seen(database)? {
        Settings::new(database.clone()).set(SEEN, &seq.to_string())?;
    }
    Ok(())
}

pub fn filters_with(database: &Database) -> Result<LogFilters, LogError> {
    let journal = Journal::new(database.clone());
    let runs = journal
        .runs(&CATALOG_KEYS)?
        .into_iter()
        .map(|run| LogRunRef {
            id: run.id,
            project: run.project,
            plugin: run.plugin,
        })
        .collect();
    Ok(LogFilters {
        runs,
        steps: journal.steps(&CATALOG_KEYS)?,
    })
}
