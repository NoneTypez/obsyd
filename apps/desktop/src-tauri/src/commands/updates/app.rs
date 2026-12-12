//! The commands and the background question of the updates (U01). The question goes to the releases list ten seconds
//! after the start and then every six hours; the window hears `UpdateStatusChanged`. «Update» downloads the package
//! the person saw, checks the runs again after the download, installs it and restarts the application.

use std::thread;
use std::time::Duration;

use tauri::{AppHandle, Manager};
use tauri_plugin_updater::{Update, Updater, UpdaterExt};
use tauri_specta::Event;

use super::{
    DownloadCount, UpdateBook, UpdateError, UpdateProgress, UpdateStatus, UpdateStatusChanged,
    admit_install, error_of,
};
use crate::commands::{AutoRefresh, NetMonitor, RefreshGate, SidecarSlot};
use crate::runs::RunBook;

/// The first question after the start: the window and the sidecar come first.
pub const FIRST_CHECK: Duration = Duration::from_secs(10);
/// Then the releases list is asked every six hours.
pub const CHECK_PERIOD: Duration = Duration::from_secs(6 * 60 * 60);
const REQUEST_TIMEOUT: Duration = Duration::from_secs(60);
/// A build for the manual update test (`OBSYD_UPDATE_TEST_INSTALL` at compile time) presses «Update» by itself when
/// a version is found, through the same path as the button: the test machine gives no script the right to press it.
/// A release build is compiled without it, so the branch is dead there.
const TEST_INSTALL: bool = option_env!("OBSYD_UPDATE_TEST_INSTALL").is_some();

/// The updater of the configuration. A build for the manual update test names another list at compile time
/// (`OBSYD_UPDATE_ENDPOINT`); a release build has none and uses `tauri.conf.json`.
fn updater(app: &AppHandle) -> tauri_plugin_updater::Result<Updater> {
    let mut builder = app.updater_builder().timeout(REQUEST_TIMEOUT);
    if let Some(endpoint) = option_env!("OBSYD_UPDATE_ENDPOINT") {
        builder = builder.endpoints(vec![tauri::Url::parse(endpoint)?])?;
    }
    builder.build()
}

fn status_of(app: &AppHandle) -> UpdateStatus {
    app.state::<UpdateBook>()
        .status(&app.package_info().version.to_string())
}

fn tell(app: &AppHandle) {
    let _ = UpdateStatusChanged {
        status: status_of(app),
    }
    .emit(app);
}

/// Asks the releases list once, keeps the answer and tells the window.
async fn ask(app: &AppHandle) -> UpdateStatus {
    let answer = match updater(app) {
        Ok(updater) => updater.check().await.map_err(|_| ()),
        Err(_) => Err(()),
    };
    app.state::<UpdateBook>().record(answer);
    tell(app);
    status_of(app)
}

/// Asks the releases list in the background for the whole run of the application.
pub fn spawn_update_watch(app: AppHandle) {
    let started = thread::Builder::new()
        .name("obsyd-update-watch".to_owned())
        .spawn(move || {
            thread::sleep(FIRST_CHECK);
            loop {
                let status = tauri::async_runtime::block_on(ask(&app));
                if TEST_INSTALL && status.available.is_some() {
                    let result = tauri::async_runtime::block_on(install_found(&app));
                    // The test reads the refusal from a file: the core never prints (tests/architecture.rs).
                    let _ = std::fs::write(
                        std::env::temp_dir().join("obsyd-update-test.txt"),
                        format!("{result:?}\n"),
                    );
                }
                thread::sleep(CHECK_PERIOD);
            }
        });
    drop(started);
}

#[tauri::command]
#[specta::specta]
pub fn update_status(app: AppHandle) -> UpdateStatus {
    status_of(&app)
}

/// «Check for updates»: asks the releases list now.
#[tauri::command]
#[specta::specta]
pub async fn check_update(app: AppHandle) -> UpdateStatus {
    ask(&app).await
}

/// Whether the application may restart now: no run holds keys and no refresh is under way.
fn may_restart(app: &AppHandle) -> Result<(), UpdateError> {
    let free = app.state::<RefreshGate>().enter().is_some();
    admit_install(true, app.state::<RunBook>().active_count(), free)
}

async fn download_and_install(app: &AppHandle, update: Update) -> Result<(), UpdateError> {
    let mut count = DownloadCount::default();
    let bytes = update
        .download(
            |chunk, total| {
                if let Some(percent) = count.add(chunk, total) {
                    let _ = UpdateProgress { percent }.emit(app);
                }
            },
            || {},
        )
        .await
        .map_err(|e| error_of(&e))?;
    // A run may have started while the package came: it is not cut.
    may_restart(app)?;
    update.install(bytes).map_err(|e| error_of(&e))
}

/// Stops what the core started before the process is replaced.
fn stop_workers(app: &AppHandle) {
    app.state::<NetMonitor>().stop();
    app.state::<AutoRefresh>().stop();
    app.state::<SidecarSlot>().stop();
}

/// Installs the found version and restarts the application; returns only when refused or failed.
async fn install_found(app: &AppHandle) -> Result<(), UpdateError> {
    let book = app.state::<UpdateBook>();
    let Some(found) = book.begin() else {
        return Err(UpdateError::Busy);
    };
    tell(app);
    let result = match found {
        None => Err(UpdateError::NoUpdate),
        Some(update) => match may_restart(app) {
            Ok(()) => download_and_install(app, update).await,
            Err(refusal) => Err(refusal),
        },
    };
    if result.is_ok() {
        stop_workers(app);
        app.restart();
    }
    book.end();
    tell(app);
    result
}

/// «Update»: installs the version the person saw and restarts the application. A refusal changes nothing.
#[tauri::command]
#[specta::specta]
pub async fn install_update(app: AppHandle) -> Result<(), UpdateError> {
    install_found(&app).await
}
