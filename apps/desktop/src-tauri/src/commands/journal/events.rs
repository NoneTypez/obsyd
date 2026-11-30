//! The «Runs» tab: a page of the lines of every run of a project, filtered in the database. Each line carries its
//! run's names, the name of its target and whether it is an error written after the place the person last saw.

use serde::{Deserialize, Serialize};
use specta::Type;

use super::LogError;
use super::counts::{LogRunRef, seen};
use crate::commands::runs::{LogLevel, LogVar, level_of, split_line};
use crate::db::{Database, Journal, JournalFilter, JournalPage, JournalRow};
use crate::runs::CATALOG_KEYS;

/// Lines a page reads: the window of the reference.
pub const PAGE: u32 = 400;

/// Which lines: one run, level and step (each optional), the order, and the place to go on from.
#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LogQuery {
    pub run: Option<String>,
    pub level: Option<LogLevel>,
    pub step: Option<String>,
    /// The oldest lines first (the first page and its next ones); otherwise the newest first.
    #[serde(default)]
    pub oldest_first: bool,
    /// Lines written before this place (the next page of the newest first).
    pub before: Option<u32>,
    /// Lines written after this place (the next page of the oldest first, or the new lines).
    pub after: Option<u32>,
}

/// Who wrote a line: a run, or a data source (none yet; the reference shows them as «System», Q108).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum LogSource {
    Run,
    Data,
}

/// One line: place, time (ISO UTC), level, who wrote it, step, catalog event, values, target and whether unread.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LogLine {
    pub seq: u32,
    pub at: String,
    pub level: LogLevel,
    pub source: LogSource,
    pub run: Option<LogRunRef>,
    pub step: String,
    pub event: String,
    pub vars: Vec<LogVar>,
    pub target: Option<String>,
    /// The attempt its target was on when it was written; none for a line about the whole run (L02).
    pub attempt: Option<u32>,
    pub unread: bool,
}

/// A page, oldest first; `total` counts the filter's lines, `more` says lines are left past the page.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LogEventsPage {
    pub lines: Vec<LogLine>,
    pub total: u32,
    pub oldest: Option<u32>,
    pub newest: Option<u32>,
    pub more: bool,
}

fn place(seq: i64) -> u32 {
    u32::try_from(seq).unwrap_or(u32::MAX)
}

fn line_of(row: JournalRow, seen: i64) -> Option<LogLine> {
    let (event, vars) = split_line(&row.message)?;
    let level = level_of(&row.level);
    Some(LogLine {
        seq: place(row.seq),
        at: row.ts,
        level,
        source: LogSource::Run,
        run: Some(LogRunRef {
            id: row.run_id,
            project: row.project,
            plugin: row.plugin,
        }),
        step: row.step,
        event,
        vars,
        target: row.target,
        attempt: row.attempt,
        unread: level == LogLevel::Error && row.seq > seen,
    })
}

pub(super) fn filter_of(query: &LogQuery) -> JournalFilter<'_> {
    JournalFilter {
        keys: &CATALOG_KEYS,
        run: query.run.as_deref(),
        level: query.level.map(LogLevel::as_str),
        step: query.step.as_deref(),
    }
}

fn page_of(query: &LogQuery, size: u32) -> JournalPage {
    match (query.after, query.before) {
        (Some(after), _) => JournalPage::After(after.into(), size),
        (None, Some(before)) => JournalPage::Before(before.into(), size),
        (None, None) if query.oldest_first => JournalPage::Oldest(size),
        (None, None) => JournalPage::Newest(size),
    }
}

/// A page of `size` lines.
pub(super) fn events_page(
    database: &Database,
    query: &LogQuery,
    size: u32,
) -> Result<LogEventsPage, LogError> {
    let journal = Journal::new(database.clone());
    let filter = filter_of(query);
    let rows = journal.events(&filter, page_of(query, size))?;
    let total = journal.count(&filter)?;
    let seen = seen(database)?;
    let full = rows.len() == size as usize;
    let oldest = rows.first().map(|row| place(row.seq));
    let newest = rows.last().map(|row| place(row.seq));
    Ok(LogEventsPage {
        lines: rows
            .into_iter()
            .filter_map(|row| line_of(row, seen))
            .collect(),
        total,
        oldest,
        newest,
        more: full,
    })
}

/// A page of the journal's lines.
pub fn events_with(database: &Database, query: &LogQuery) -> Result<LogEventsPage, LogError> {
    events_page(database, query, PAGE)
}
