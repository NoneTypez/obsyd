//! Restoring from a backup (A03, ADR 0032). The core shows the "Open" dialog and keeps the chosen path; the
//! interface gets the name and the size to show and later sends only the password. The password of the backup
//! becomes the master password of the restored vault (Q32); the restored vault has no recovery key.

use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};

use serde::Serialize;
use specta::Type;
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;
use tauri_specta::Event;

use super::VaultHandle;
use super::vault::{AppVault, emit_events};
use crate::vault::{PasswordInput, RestoreMode, RestoreReport, RestoreStep, VaultError};

/// The label of the file type in the system dialog: a name for the operating system, not interface text.
const DIALOG_FILTER: &str = "OBSYD backup";
const BACKUP_EXTENSION: &str = "obsyd";

/// The backup file the person chose. Lives in the core only: the window never learns the path.
#[derive(Default)]
pub struct PickedBackup(Mutex<Option<PathBuf>>);

impl PickedBackup {
    pub fn get(&self) -> Option<PathBuf> {
        self.0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }

    /// Holds a chosen file (also for the settings' restore, S05).
    pub fn hold(&self, path: PathBuf) {
        *self.0.lock().unwrap_or_else(PoisonError::into_inner) = Some(path);
    }

    pub(crate) fn clear(&self) {
        *self.0.lock().unwrap_or_else(PoisonError::into_inner) = None;
    }
}

/// What the restore screen shows about the chosen file: its name without the extension and its size.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BackupFileInfo {
    pub name: String,
    /// Kilobytes, rounded up.
    pub size_kb: u32,
}

/// How far the restore has got, 0 to 100. The only thing the event carries.
#[derive(Debug, Clone, Copy, Serialize, Type, Event)]
#[serde(rename_all = "camelCase")]
pub struct RestoreProgress {
    pub percent: u8,
}

fn percent_of(step: RestoreStep) -> u8 {
    match step {
        RestoreStep::FileRead => 10,
        RestoreStep::KeyOpened => 55,
        RestoreStep::DatabaseInstalled => 85,
        RestoreStep::Opened => 100,
    }
}

pub(crate) fn describe(path: &Path) -> Result<BackupFileInfo, VaultError> {
    let bytes = std::fs::metadata(path)
        .map_err(|_| VaultError::Storage)?
        .len();
    let name = path
        .file_stem()
        .map(|stem| stem.to_string_lossy().into_owned())
        .unwrap_or_default();
    Ok(BackupFileInfo {
        name,
        size_kb: u32::try_from(bytes.div_ceil(1024)).unwrap_or(u32::MAX),
    })
}

/// Holds the chosen file. `None` is a closed dialog: nothing changes. A file that cannot be read is not held.
pub(super) fn pick_with(
    picked: &PickedBackup,
    chosen: Option<PathBuf>,
) -> Result<Option<BackupFileInfo>, VaultError> {
    let Some(path) = chosen else {
        return Ok(None);
    };
    let info = describe(&path)?;
    picked.hold(path);
    Ok(Some(info))
}

/// Restores the chosen file onto a clean install; reports each step as a percent. A refusal keeps the file chosen
/// so the person can try another password; a success forgets it.
pub(super) fn restore_with(
    vault: &mut AppVault,
    picked: &PickedBackup,
    password: String,
    progress: &mut dyn FnMut(u8),
) -> Result<RestoreReport, VaultError> {
    let path = picked.get().ok_or(VaultError::NotABackup)?;
    let password = PasswordInput::new(password);
    let report = vault.restore_backup_with_progress(
        &path,
        &password,
        &password,
        RestoreMode::CleanInstall,
        &mut |step| progress(percent_of(step)),
    )?;
    picked.clear();
    Ok(report)
}

/// Shows the system "Open" dialog for a backup. The window passes nothing in and gets no path back.
#[tauri::command]
#[specta::specta]
pub async fn pick_backup_file(
    app: AppHandle,
    picked: State<'_, PickedBackup>,
) -> Result<Option<BackupFileInfo>, VaultError> {
    let chosen = app
        .dialog()
        .file()
        .add_filter(DIALOG_FILTER, &[BACKUP_EXTENSION])
        .blocking_pick_file()
        .and_then(|file| file.into_path().ok());
    pick_with(&picked, chosen)
}

/// Restores the chosen backup under its own password, which becomes the master password (ADR 0032). The fourth
/// command that takes a password; it returns counts only.
#[tauri::command]
#[specta::specta]
pub async fn restore_backup(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    picked: State<'_, PickedBackup>,
    password: String,
) -> Result<RestoreReport, VaultError> {
    let (result, events) = vault.call(|v| {
        restore_with(v, &picked, password, &mut |percent| {
            let _ = RestoreProgress { percent }.emit(&app);
        })
    });
    emit_events(&app, events);
    result
}
