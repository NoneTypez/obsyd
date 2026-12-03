//! The backup of the settings (S05, ADR 0101). An export is sealed with the master password, typed again, and goes
//! where the system "Save as" dialog of the core puts it; the window gets the name and the size, never the place.
//! A restore replaces the open vault with the file the system "Open" dialog chose (A03's `pick_backup_file`), after
//! the typed word and the backup's password, which becomes the master password (Q32). It is refused while a run of
//! any kind goes on or holds keys, and while balances are refreshed; nothing changes before every check passed.

use std::path::Path;

use serde::Serialize;
use specta::Type;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;

use crate::commands::restore::describe;
use crate::commands::settings::CheckedSource;
use crate::commands::vault::emit_events;
use crate::commands::{CheckedProxy, PickedBackup, PullGate, RefreshGate, VaultHandle};
use crate::db::{ActivityLog, Exports, SqliteStore};
use crate::runs::RunBook;
use crate::vault::{
    Clock, PasswordInput, RestoreMode, RestoreReport, Vault, VaultError, VaultEvent, VaultState,
};

/// The word that confirms a restore, in both languages of the catalog (`st.rst.word`).
pub const RESTORE_WORDS: [&str; 2] = ["REPLACE", "ЗАМЕНИТЬ"];

/// A saved backup as the toast names it: the file name without the extension and its size.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BackupSaved {
    pub name: String,
    pub size_kb: u32,
}

/// Why the settings' backup was refused. Every refusal about the chosen file or its password is `WrongBackup`, the
/// one sentence of the restore (Q39).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum BackupError {
    Locked,
    /// The master password of an export is wrong.
    WrongPassword,
    /// The backup's password is wrong, or the file is not a backup, is damaged or newer.
    WrongBackup,
    /// The typed word is not the word of the catalog.
    WrongWord,
    /// A run goes on (or is paused) and holds keys of the vault that would be replaced.
    InActiveRun,
    /// A refresh of balances is under way: its answers belong to the vault that would be replaced.
    Busy,
    /// The file could not be written where the person chose.
    NotWritten,
    Storage,
}

impl From<VaultError> for BackupError {
    fn from(error: VaultError) -> Self {
        match error {
            VaultError::Locked => Self::Locked,
            VaultError::WrongPassword => Self::WrongPassword,
            VaultError::WrongBackupPassword
            | VaultError::NotABackup
            | VaultError::BackupDamaged
            | VaultError::BackupFromNewerVersion => Self::WrongBackup,
            _ => Self::Storage,
        }
    }
}

fn audit<C: Clock>(
    vault: &mut Vault<SqliteStore, C>,
    action: &str,
    details: &str,
) -> Result<(), BackupError> {
    ActivityLog::new(vault.store_mut().database())
        .append("vault", action, details)
        .map(|_| ())
        .map_err(|_| BackupError::Storage)
}

/// The name as a log field: the separators of `key=value; …` and line breaks become `_`.
fn field_text(name: &str) -> String {
    name.chars()
        .map(|c| {
            if matches!(c, ';' | '=') || c.is_control() {
                '_'
            } else {
                c
            }
        })
        .collect()
}

/// The export's first step: the master password, before the system dialog asks for a place.
pub fn check_export_password<C: Clock>(
    vault: &mut Vault<SqliteStore, C>,
    password: &PasswordInput,
) -> Result<(), BackupError> {
    vault.check_password(password).map_err(BackupError::from)
}

/// Writes the backup to the chosen place and logs its name and size (`vault/backup_export`), never the place.
pub fn write_backup_with<C: Clock>(
    vault: &mut Vault<SqliteStore, C>,
    password: &PasswordInput,
    path: &Path,
) -> Result<BackupSaved, BackupError> {
    vault
        .export_backup(password, path)
        .map_err(|error| match error {
            VaultError::Storage => BackupError::NotWritten,
            other => BackupError::from(other),
        })?;
    let info = describe(path).map_err(|_| BackupError::NotWritten)?;
    let details = format!("name={}; kb={}", field_text(&info.name), info.size_kb);
    audit(vault, "backup_export", &details)?;
    Ok(BackupSaved {
        name: info.name,
        size_kb: info.size_kb,
    })
}

/// Replaces the open vault with the chosen backup. `going` is the number of runs the book holds; the caller holds
/// the refresh gate. A refusal keeps the file chosen and changes nothing.
pub fn replace_with<C: Clock>(
    vault: &mut Vault<SqliteStore, C>,
    picked: &PickedBackup,
    password: String,
    word: &str,
    going: usize,
) -> Result<RestoreReport, BackupError> {
    if vault.status().map_err(BackupError::from)? != VaultState::Unlocked {
        return Err(BackupError::Locked);
    }
    if !RESTORE_WORDS.contains(&word.trim()) {
        return Err(BackupError::WrongWord);
    }
    if going > 0 {
        return Err(BackupError::InActiveRun);
    }
    let path = picked.get().ok_or(BackupError::WrongBackup)?;
    let password = PasswordInput::new(password);
    // The file and its password are judged while the vault is still open: a refusal leaves everything as it was.
    vault.check_backup(&path, &password)?;
    vault.lock();
    let report = vault.restore_backup(&path, &password, &password, RestoreMode::ReplaceExisting)?;
    picked.clear();
    let details = format!(
        "profiles={}; wallets={}; exchanges={}",
        report.profiles, report.wallets, report.exchange_accounts
    );
    audit(vault, "backup_restore", &details)?;
    Ok(report)
}

/// The window hears the vault opened again, not the lock in between: the lock watcher would take the person to the
/// unlock screen of a vault that is already open.
pub fn kept_events(events: Vec<VaultEvent>) -> Vec<VaultEvent> {
    events
        .into_iter()
        .filter(|e| *e != VaultEvent::StateChanged(VaultState::Locked))
        .collect()
}

const DIALOG_FILTER: &str = "OBSYD backup";
const BACKUP_EXTENSION: &str = "obsyd";

/// `obsyd-backup-<date>.obsyd`, the name the "Save as" dialog offers; the person may change it.
pub fn default_file_name(date: &str) -> String {
    format!("obsyd-backup-{date}.{BACKUP_EXTENSION}")
}

/// Exports a backup: the password first, then the system "Save as" (outside the vault lock, so the idle timer and
/// other commands go on), then the file. `None` is a closed dialog: nothing was written.
#[tauri::command]
#[specta::specta]
pub async fn export_backup_file(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    password: String,
) -> Result<Option<BackupSaved>, BackupError> {
    let password = PasswordInput::new(password);
    let (checked, events) = vault.call(|v| {
        Ok(check_export_password(v, &password).and_then(|()| {
            Exports::new(v.store_mut().database())
                .today()
                .map_err(|_| BackupError::Storage)
        }))
    });
    emit_events(&app, events);
    let date = checked.map_err(BackupError::from)??;
    let chosen = app
        .dialog()
        .file()
        .set_file_name(default_file_name(&date))
        .add_filter(DIALOG_FILTER, &[BACKUP_EXTENSION])
        .blocking_save_file()
        .and_then(|file| file.into_path().ok());
    let Some(path) = chosen else {
        return Ok(None);
    };
    let (saved, events) = vault.call(|v| Ok(write_backup_with(v, &password, &path)));
    emit_events(&app, events);
    saved.map_err(BackupError::from)?.map(Some)
}

/// Replaces the open vault with the backup `pick_backup_file` chose, after the typed word and the backup's password.
#[tauri::command]
#[specta::specta]
pub async fn replace_from_backup(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    picked: State<'_, PickedBackup>,
    password: String,
    word: String,
) -> Result<RestoreReport, BackupError> {
    let (runs, refresh, pull) = (
        app.state::<RunBook>(),
        app.state::<RefreshGate>(),
        app.state::<PullGate>(),
    );
    // No refresh or address pull may start, or be under way, while the vault is replaced.
    let Some(_refreshing) = refresh.enter() else {
        return Err(BackupError::Busy);
    };
    if !pull.try_enter() {
        return Err(BackupError::Busy);
    }
    let (result, events) = vault.call(|v| {
        Ok(replace_with(
            v,
            &picked,
            password,
            &word,
            runs.active_count(),
        ))
    });
    pull.leave();
    let result = result.map_err(BackupError::from)?;
    // A failure after the lock leaves the vault locked: the window must hear it and go to the unlock screen.
    let events = if result.is_ok() {
        kept_events(events)
    } else {
        events
    };
    if result.is_ok() {
        // What was checked against the old vault is gone with it.
        app.state::<CheckedProxy>().clear();
        app.state::<CheckedSource>().clear();
    }
    emit_events(&app, events);
    result
}
