//! The Tauri side of the journal: the database of the unlocked vault. The new lines are heard through `RunLogged`
//! (RN04); the audit is read each time its tab is shown, as every record is an action of the person elsewhere.

use tauri::AppHandle;

use super::LogError;
use super::audit::{AuditPage, AuditRequest, audit_with};
use super::counts::{LogCounts, LogFilters, counts_with, filters_with, mark_seen_with};
use super::events::{LogEventsPage, LogQuery, events_with};
use crate::commands::runs::database;

/// A page of the lines of every run of a project.
#[tauri::command]
#[specta::specta]
pub async fn log_events(app: AppHandle, query: LogQuery) -> Result<LogEventsPage, LogError> {
    events_with(&database(&app).ok_or(LogError::Locked)?, &query)
}

/// The counts of the tabs and the unread errors of one run, or of all.
#[tauri::command]
#[specta::specta]
pub async fn log_counts(app: AppHandle, run: Option<String>) -> Result<LogCounts, LogError> {
    counts_with(&database(&app).ok_or(LogError::Locked)?, run.as_deref())
}

/// The runs and steps the filters offer.
#[tauri::command]
#[specta::specta]
pub async fn log_filters(app: AppHandle) -> Result<LogFilters, LogError> {
    filters_with(&database(&app).ok_or(LogError::Locked)?)
}

/// The person saw the lines up to `seq` (on leaving the journal).
#[tauri::command]
#[specta::specta]
pub async fn mark_log_seen(app: AppHandle, seq: u32) -> Result<(), LogError> {
    mark_seen_with(&database(&app).ok_or(LogError::Locked)?, seq)
}

/// A page of the audit records, newest first.
#[tauri::command]
#[specta::specta]
pub async fn audit_log(app: AppHandle, request: AuditRequest) -> Result<AuditPage, LogError> {
    audit_with(&database(&app).ok_or(LogError::Locked)?, &request)
}
