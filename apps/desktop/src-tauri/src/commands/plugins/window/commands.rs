//! The window commands of plugins (PL04, ADR 0083). The core shows the "Choose folder" dialog and keeps the path; the
//! window sends no path. The database is taken under the vault lock and released before the sidecar is asked, as a
//! check or an install may take seconds.

use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;

use super::super::{PluginError, PluginPins};
use super::{
    PickedPlugin, PluginCheck, PluginFolderInfo, PluginInstalled, PluginPage, PluginRoot,
    PluginRow, check_with, delete_with, install_with, list_with, page_with, pick_with,
    set_enabled_with,
};
use crate::commands::vault::emit_events;
use crate::commands::{SidecarSlot, VaultHandle};
use crate::db::Database;
use crate::sidecar::SidecarError;
use crate::vault::VaultState;

/// The database while the vault is open; `Locked` otherwise.
fn database(app: &AppHandle) -> Result<Database, PluginError> {
    let (database, events) = app.state::<VaultHandle>().call(|vault| {
        Ok(matches!(vault.status()?, VaultState::Unlocked).then(|| vault.store_mut().database()))
    });
    emit_events(app, events);
    database.ok().flatten().ok_or(PluginError::Locked)
}

/// Runs a flow off the async workers with the database and the sidecar of the application.
async fn with_sidecar<T: Send + 'static>(
    app: AppHandle,
    flow: impl FnOnce(&AppHandle, &Database, super::super::SidecarCall<'_>) -> Result<T, PluginError>
    + Send
    + 'static,
) -> Result<T, PluginError> {
    let task = tauri::async_runtime::spawn_blocking(move || {
        let database = database(&app)?;
        let supervisor = app.state::<SidecarSlot>().current();
        let call = |method: &str, params, timeout| match &supervisor {
            Some(supervisor) => supervisor.call(method, params, timeout),
            None => Err(SidecarError::NotRunning),
        };
        flow(&app, &database, &call)
    });
    task.await.unwrap_or(Err(PluginError::Storage))
}

/// «Choose a plugin folder»: the system dialog; `null` when it was closed (nothing changes).
#[tauri::command]
#[specta::specta]
pub async fn pick_plugin_folder(
    app: AppHandle,
    picked: State<'_, PickedPlugin>,
) -> Result<Option<PluginFolderInfo>, PluginError> {
    let chosen = app
        .dialog()
        .file()
        .blocking_pick_folder()
        .and_then(|folder| folder.into_path().ok());
    Ok(pick_with(&picked, chosen))
}

/// «Check the package»: the check of the chosen folder, with the hash the person expects (whole, either case).
#[tauri::command]
#[specta::specta]
pub async fn check_plugin_folder(
    app: AppHandle,
    expected_hash: Option<String>,
) -> Result<PluginCheck, PluginError> {
    with_sidecar(app, move |app, _, call| {
        check_with(&app.state::<PickedPlugin>(), call, expected_hash.as_deref())
    })
    .await
}

/// «Install plugin» after the trust: installs exactly the code whose hash passed the check.
#[tauri::command]
#[specta::specta]
pub async fn install_plugin(app: AppHandle) -> Result<PluginInstalled, PluginError> {
    with_sidecar(app, |app, database, call| {
        let root = &app.state::<PluginRoot>().0;
        install_with(
            database,
            call,
            &app.state::<PluginPins>(),
            root,
            &app.state::<PickedPlugin>(),
        )
    })
    .await
}

/// Closing the wizard: the core forgets the folder and its check.
#[tauri::command]
#[specta::specta]
pub fn forget_plugin_folder(picked: State<'_, PickedPlugin>) {
    picked.forget();
}

/// Every installed plugin, by name.
#[tauri::command]
#[specta::specta]
pub async fn list_plugins(app: AppHandle) -> Result<Vec<PluginRow>, PluginError> {
    list_with(&database(&app)?)
}

/// The page of one plugin (PL05): its entry, the projects that use it and its newest runs.
#[tauri::command]
#[specta::specta]
pub async fn plugin_page(app: AppHandle, plugin_id: String) -> Result<PluginPage, PluginError> {
    page_with(&database(&app)?, &plugin_id)
}

/// The switch of a plugin: only an enabled plugin can be chosen for a new run (RN03).
#[tauri::command]
#[specta::specta]
pub async fn set_plugin_enabled(
    app: AppHandle,
    plugin_id: String,
    enabled: bool,
) -> Result<(), PluginError> {
    set_enabled_with(&database(&app)?, &plugin_id, enabled)
}

/// «Delete plugin»: its tasks and past runs stay without it; refused while a going run holds it.
#[tauri::command]
#[specta::specta]
pub async fn delete_plugin(app: AppHandle, plugin_id: String) -> Result<(), PluginError> {
    with_sidecar(app, move |app, database, call| {
        let root = &app.state::<PluginRoot>().0;
        delete_with(database, call, &app.state::<PluginPins>(), root, &plugin_id)
    })
    .await
}
