//! The live log of the run card (RN04, ADR 0089). A stored line is `key; name=value` made only of checked values
//! (ADR 0078), so the core splits it into the key and its values. The card shows the lines its catalog has words
//! for (`rn.ev.*`); signatures, sends, receipts and refusals are for the journal (L01). A page is read by the place
//! of its lines: the newest, those before the oldest shown, those after the newest.

use serde::{Deserialize, Serialize};
use specta::Type;

use super::super::RunControlError;
use crate::db::{Database, DbError, LogPage, LogRow, Runs};
use crate::runs::CATALOG_KEYS;

/// Lines a page reads from the database.
const PAGE: u32 = 200;

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RunLogRequest {
    pub run_id: String,
    /// Lines written before this place (an older page).
    pub before: Option<u32>,
    /// Lines written after this place (the new ones).
    pub after: Option<u32>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum LogLevel {
    Info,
    Warn,
    Error,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[cfg_attr(test, derive(serde::Deserialize))]
pub struct LogVar {
    pub name: String,
    pub value: String,
}

/// One line: its place, time (ISO UTC), level, step, event, values and the name of the target it is about.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RunLogLine {
    pub seq: u32,
    pub at: String,
    pub level: LogLevel,
    pub step: String,
    /// The catalog event (`rn.ev.<event>`).
    pub event: String,
    pub vars: Vec<LogVar>,
    pub target: Option<String>,
}

/// A page of lines, oldest first; `oldest`/`newest` are the places read (shown or not), `more` whether older
/// lines are left.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RunLogPage {
    pub lines: Vec<RunLogLine>,
    pub oldest: Option<u32>,
    pub newest: Option<u32>,
    pub more: bool,
}

fn place(seq: i64) -> u32 {
    u32::try_from(seq).unwrap_or(u32::MAX)
}

impl LogLevel {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Info => "info",
            Self::Warn => "warn",
            Self::Error => "error",
        }
    }
}

pub(crate) fn level_of(text: &str) -> LogLevel {
    match text {
        "error" => LogLevel::Error,
        "warn" => LogLevel::Warn,
        _ => LogLevel::Info,
    }
}

/// The key and the values of a stored message `key; name=value`.
pub(crate) fn split_line(message: &str) -> Option<(String, Vec<LogVar>)> {
    let mut parts = message.split("; ");
    let key = parts.next()?.to_owned();
    let vars = parts
        .filter_map(|part| part.split_once('='))
        .map(|(name, value)| LogVar {
            name: name.to_owned(),
            value: value.to_owned(),
        })
        .collect();
    Some((key, vars))
}

/// The key and values of a stored message; none for a line the card has no words for. A limit other than the
/// spend limit is said by the meter and `limitStop`, not by `limitReached` (its words name the spend).
fn line_of(row: LogRow) -> Option<RunLogLine> {
    let (key, vars) = split_line(&row.message)?;
    let not_spend = key == "limitReached"
        && !vars
            .iter()
            .any(|var| var.name == "limit" && var.value == "spend");
    if !CATALOG_KEYS.contains(&key.as_str()) || not_spend {
        return None;
    }
    Some(RunLogLine {
        seq: place(row.seq),
        at: row.ts,
        level: level_of(&row.level),
        step: row.step,
        event: key,
        vars,
        target: row.target,
    })
}

pub fn log_with(
    database: &Database,
    request: &RunLogRequest,
) -> Result<RunLogPage, RunControlError> {
    let page = match (request.after, request.before) {
        (Some(after), _) => LogPage::after(after.into(), PAGE),
        (None, Some(before)) => LogPage::before(before.into(), PAGE),
        (None, None) => LogPage::newest(PAGE),
    };
    let rows = Runs::new(database.clone())
        .log_page(&request.run_id, page)
        .map_err(|error| match error {
            DbError::Closed => RunControlError::Locked,
            _ => RunControlError::Storage,
        })?;
    let full = rows.len() == PAGE as usize;
    let oldest = rows.first().map(|row| place(row.seq));
    let newest = rows.last().map(|row| place(row.seq));
    Ok(RunLogPage {
        more: request.after.is_none() && full,
        lines: rows.into_iter().filter_map(line_of).collect(),
        oldest,
        newest,
    })
}
