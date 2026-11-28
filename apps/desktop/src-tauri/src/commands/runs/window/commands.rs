//! The Tauri side of the runs window: the database of the unlocked vault, the book of this process, the event.

use serde::Serialize;
use specta::Type;
use tauri::{AppHandle, Manager};
use tauri_specta::Event;

use super::{RunControlError, RunRow, RunState, control_with, list_with};
use crate::commands::VaultHandle;
use crate::commands::vault::emit_events;
use crate::db::Database;
use crate::runs::RunBook;
use crate::vault::{Clock, SystemClock, VaultState};

/// A run changed its status: it started, paused, resumed or ended. Its id and status only.
#[derive(Debug, Clone, Serialize, Type, tauri_specta::Event)]
#[serde(rename_all = "camelCase")]
pub struct RunsChanged {
    pub run_id: String,
    pub status: RunState,
}

pub(super) fn database(app: &AppHandle) -> Option<Database> {
    let (database, events) = app.state::<VaultHandle>().call(|vault| {
        Ok(matches!(vault.status()?, VaultState::Unlocked).then(|| vault.store_mut().database()))
    });
    emit_events(app, events);
    database.ok().flatten()
}

/// The book tells the window about every change of a run's status.
pub fn listen_runs(app: &AppHandle) {
    let handle = app.clone();
    app.state::<RunBook>().on_change(move |run, status| {
        let event = RunsChanged {
            run_id: run.to_owned(),
            status: status.into(),
        };
        let _ = event.emit(&handle);
    });
    let handle = app.clone();
    app.state::<RunBook>().on_log(move |run| {
        let _ = super::RunLogged {
            run_id: run.to_owned(),
        }
        .emit(&handle);
    });
}

/// Every run of a project, newest first (RN02).
#[tauri::command]
#[specta::specta]
pub async fn list_runs(app: AppHandle) -> Result<Vec<RunRow>, RunControlError> {
    let database = database(&app).ok_or(RunControlError::Locked)?;
    list_with(&database).map_err(|_| RunControlError::Storage)
}

fn control(app: &AppHandle, run_id: &str, pause: bool) -> Result<(), RunControlError> {
    let database = database(app).ok_or(RunControlError::Locked)?;
    let now = SystemClock.now_ms();
    control_with(&app.state::<RunBook>(), &database, run_id, pause, now)
}

/// Pauses a run that goes on: it keeps its keys and its deadline and signs nothing until it resumes.
#[tauri::command]
#[specta::specta]
pub async fn pause_run(app: AppHandle, run_id: String) -> Result<(), RunControlError> {
    control(&app, &run_id, true)
}

/// Resumes a paused run under the same permit.
#[tauri::command]
#[specta::specta]
pub async fn resume_run(app: AppHandle, run_id: String) -> Result<(), RunControlError> {
    control(&app, &run_id, false)
}
