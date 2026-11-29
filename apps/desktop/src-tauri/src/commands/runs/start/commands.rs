//! The Tauri side of a new run: the database of the unlocked vault, the book and the pins of this process, and the
//! runner of the plugin on its own thread, so «Start run» answers once the permit is written.

use std::thread;

use tauri::{AppHandle, Manager};

use tauri_specta::Event;

use super::{
    DryRunProgress, DryRunReport, RunDraft, RunOptions, RunPlan, RunRequest, StartRun,
    StartRunError, dry_report, like_with, open_trial_with, options_with, plan_with, start_with,
};
use crate::commands::plugins::{
    BrowserRoot, PluginPins, PluginRoot, PluginRunner, TrialPlugin, TrialRunner, run_plugin_with,
    run_trial_with,
};
use crate::commands::vault::emit_events;
use crate::commands::{SidecarSlot, VaultHandle};
use crate::db::{Database, Plugins, Runs};
use crate::runs::{RunBook, TrialBook, Word};
use crate::sidecar::SidecarError;
use crate::vault::{Clock, SystemClock, VaultState};

fn database(app: &AppHandle) -> Result<Database, StartRunError> {
    let (database, events) = app.state::<VaultHandle>().call(|vault| {
        Ok(matches!(vault.status()?, VaultState::Unlocked).then(|| vault.store_mut().database()))
    });
    emit_events(app, events);
    database.ok().flatten().ok_or(StartRunError::Locked)
}

async fn blocking<T: Send + 'static>(
    app: AppHandle,
    flow: impl FnOnce(&AppHandle) -> Result<T, StartRunError> + Send + 'static,
) -> Result<T, StartRunError> {
    let task = tauri::async_runtime::spawn_blocking(move || flow(&app));
    task.await.unwrap_or(Err(StartRunError::Storage))
}

/// The word a crash names the plugin by: its key, `-` read as `_`.
fn plugin_word(database: &Database, run: &str) -> Word {
    let key = Runs::new(database.clone())
        .get(run)
        .ok()
        .and_then(|record| record.plugin)
        .and_then(|pin| Plugins::new(database.clone()).get(&pin.plugin_id).ok())
        .map(|plugin| plugin.key.replace('-', "_"));
    key.and_then(|key| Word::parse(&key))
        .unwrap_or_else(|| Word::of("plugin"))
}

/// Carries the run out target by target; a runner that cannot go on ends the run as failed.
pub(crate) fn spawn_runner(app: AppHandle, database: Database, run: String) {
    thread::spawn(move || {
        let supervisor = app.state::<SidecarSlot>().current();
        let call = |method: &str, params, timeout| match &supervisor {
            Some(supervisor) => supervisor.call(method, params, timeout),
            None => Err(SidecarError::NotRunning),
        };
        let clock = || SystemClock.now_ms();
        let runner = PluginRunner {
            vault: &app.state::<VaultHandle>(),
            book: &app.state::<RunBook>(),
            pins: &app.state::<PluginPins>(),
            call: &call,
            root: &app.state::<PluginRoot>().0,
            browsers: &app.state::<BrowserRoot>().0,
            clock: &clock,
        };
        if run_plugin_with(&runner, &run).is_err() {
            let word = plugin_word(&database, &run);
            runner.book.crash(&database, &run, &word, clock());
        }
    });
}

/// The projects, the task plugins and the groups the wizard chooses from.
#[tauri::command]
#[specta::specta]
pub async fn new_run_options(app: AppHandle) -> Result<RunOptions, StartRunError> {
    blocking(app, |app| options_with(&database(app)?)).await
}

/// The targets of a run and the skipped ones («Targets», «Preview»).
#[tauri::command]
#[specta::specta]
pub async fn plan_run(app: AppHandle, request: RunRequest) -> Result<RunPlan, StartRunError> {
    blocking(app, move |app| plan_with(&database(app)?, &request)).await
}

/// «Start run» of the permission: the typed number of targets confirms (ADR 0020). Returns the run's id.
#[tauri::command]
#[specta::specta]
pub async fn start_run(app: AppHandle, run: StartRun) -> Result<String, StartRunError> {
    blocking(app, move |app| {
        let database = database(app)?;
        let now = SystemClock.now_ms();
        let book = app.state::<RunBook>();
        let (started, events) = app
            .state::<VaultHandle>()
            .call(|vault| Ok(start_with(vault, &book, &database, &run, now)));
        emit_events(app, events);
        let id = started.map_err(|_| StartRunError::Locked)??;
        spawn_runner(app.clone(), database, id.clone());
        Ok(id)
    })
    .await
}

/// «New run like this»: the project, the plugin and the limits of a run.
#[tauri::command]
#[specta::specta]
pub async fn run_like(app: AppHandle, run_id: String) -> Result<RunDraft, StartRunError> {
    blocking(app, move |app| like_with(&database(app)?, &run_id)).await
}

/// Carries the trial out target by target, telling the window after each one.
fn spawn_trial(app: AppHandle, trial: String, plugin: TrialPlugin) {
    thread::spawn(move || {
        let supervisor = app.state::<SidecarSlot>().current();
        let call = |method: &str, params, timeout| match &supervisor {
            Some(supervisor) => supervisor.call(method, params, timeout),
            None => Err(SidecarError::NotRunning),
        };
        let clock = || SystemClock.now_ms();
        let progress = |done: usize, total: usize| {
            let count = |n: usize| u32::try_from(n).unwrap_or(u32::MAX);
            let event = DryRunProgress {
                trial_id: trial.clone(),
                done: count(done),
                total: count(total),
            };
            drop(event.emit(&app));
        };
        let trials = app.state::<TrialBook>();
        let runner = TrialRunner {
            vault: &app.state::<VaultHandle>(),
            trials: &trials,
            pins: &app.state::<PluginPins>(),
            call: &call,
            root: &app.state::<PluginRoot>().0,
            browsers: &app.state::<BrowserRoot>().0,
            clock: &clock,
            progress: &progress,
        };
        if run_trial_with(&runner, &trial, &plugin).is_err() {
            trials.cancel(&trial);
        }
        progress(0, 0);
    });
}

/// «Preview»: the trial of the plan (RN03b) — nothing is signed or sent. Returns the trial's id at once; a newer
/// trial replaces an older one.
#[tauri::command]
#[specta::specta]
pub async fn dry_run(app: AppHandle, request: RunRequest) -> Result<String, StartRunError> {
    blocking(app, move |app| {
        let database = database(app)?;
        let (trial, plugin) = open_trial_with(&app.state::<TrialBook>(), &database, &request)?;
        spawn_trial(app.clone(), trial.clone(), plugin);
        Ok(trial)
    })
    .await
}

/// The report of the trial: each target's estimate and outcome, the totals, how far it is.
#[tauri::command]
#[specta::specta]
pub async fn dry_run_report(
    app: AppHandle,
    trial_id: String,
) -> Result<DryRunReport, StartRunError> {
    dry_report(&app.state::<TrialBook>(), &trial_id).ok_or(StartRunError::UnknownRun)
}

/// «Back» or leaving the preview: the target in flight is aborted and no other starts.
#[tauri::command]
#[specta::specta]
pub async fn cancel_dry_run(app: AppHandle, trial_id: String) -> Result<(), StartRunError> {
    app.state::<TrialBook>().cancel(&trial_id);
    Ok(())
}
