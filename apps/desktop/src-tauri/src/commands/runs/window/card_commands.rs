//! The Tauri side of the run card (RN04, ADR 0089): the database of the unlocked vault, the book, the pins and the
//! plugins folder of this process; a follow-up starts its runner on its own thread, as «Start run» does.

use serde::Serialize;
use specta::Type;
use tauri::{AppHandle, Manager};

use super::RunControlError;
use super::card::{
    FollowUp, GoingRunRow, RunDetail, RunLogPage, RunLogRequest, detail_with, follow_up_with,
    going_with, log_with, retry_with, stop_with,
};
use super::commands::database;
use crate::commands::VaultHandle;
use crate::commands::plugins::{PluginPins, PluginRoot};
use crate::commands::runs::StartRunError;
use crate::commands::runs::start::spawn_runner;
use crate::commands::vault::emit_events;
use crate::runs::RunBook;
use crate::vault::{Clock, SystemClock};

/// A run's log has a new line: its id only.
#[derive(Debug, Clone, Serialize, Type, tauri_specta::Event)]
#[serde(rename_all = "camelCase")]
pub struct RunLogged {
    pub run_id: String,
}

/// The card of a run of a project.
#[tauri::command]
#[specta::specta]
pub async fn run_detail(app: AppHandle, run_id: String) -> Result<RunDetail, RunControlError> {
    let database = database(&app).ok_or(RunControlError::Locked)?;
    detail_with(&database, &app.state::<PluginRoot>().0, &run_id)
}

/// A page of a run's log: the newest, older or newer lines.
#[tauri::command]
#[specta::specta]
pub async fn run_log(
    app: AppHandle,
    request: RunLogRequest,
) -> Result<RunLogPage, RunControlError> {
    let database = database(&app).ok_or(RunControlError::Locked)?;
    log_with(&database, &request)
}

/// «Stop run»: the run ends now; targets that did not start stay as they are.
#[tauri::command]
#[specta::specta]
pub async fn stop_run(app: AppHandle, run_id: String) -> Result<(), RunControlError> {
    let database = database(&app).ok_or(RunControlError::Locked)?;
    stop_with(
        &app.state::<RunBook>(),
        &database,
        &run_id,
        SystemClock.now_ms(),
    )
}

/// «Retry failed» of a run that goes on: its failed targets run again within the same limits. How many.
#[tauri::command]
#[specta::specta]
pub async fn retry_failed_items(app: AppHandle, run_id: String) -> Result<u32, RunControlError> {
    let database = database(&app).ok_or(RunControlError::Locked)?;
    let held = app.state::<PluginPins>().steps(&run_id).is_some();
    let book = app.state::<RunBook>();
    retry_with(&book, &database, (&run_id, held), SystemClock.now_ms())
}

/// «Retry failed» or «Run the rest» of an ended run: a new run under a new permit, the typed number of its
/// targets confirming it (ADR 0020). The new run's id.
#[tauri::command]
#[specta::specta]
pub async fn follow_up_run(app: AppHandle, follow_up: FollowUp) -> Result<String, StartRunError> {
    let task = tauri::async_runtime::spawn_blocking(move || {
        let database = database(&app).ok_or(StartRunError::Locked)?;
        let book = app.state::<RunBook>();
        let now = SystemClock.now_ms();
        let (started, events) = app
            .state::<VaultHandle>()
            .call(|vault| Ok(follow_up_with(vault, &book, &database, &follow_up, now)));
        emit_events(&app, events);
        let id = started.map_err(|_| StartRunError::Locked)??;
        spawn_runner(app.clone(), database, id.clone());
        Ok(id)
    });
    task.await.unwrap_or(Err(StartRunError::Storage))
}

/// The runs of projects that go on, from the memory of this process: also while the vault is locked.
#[tauri::command]
#[specta::specta]
pub async fn going_runs(app: AppHandle) -> Vec<GoingRunRow> {
    going_with(&app.state::<RunBook>())
}
