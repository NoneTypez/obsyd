//! The commands of the import dialog (W04, ADR 0045). The window passes no path and no line: it asks the core to
//! show "Open", to import the chosen file, to cancel, and to delete or forget the file afterwards.

use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;
use tauri_specta::Event;

use super::super::WalletError;
use super::file::{KeyFileInfo, PickedKeyFile, delete_with, pick_with, read_picked};
use super::run::{ImportProgress, ImportSummary, import_text_with};
use crate::commands::VaultHandle;
use crate::commands::vault::emit_events;

/// The label of the file type in the system dialog: a name for the operating system, not interface text.
const DIALOG_FILTER: &str = "Text";
const KEY_FILE_EXTENSION: &str = "txt";

/// The flag of «Cancel»: set by `cancel_import` without the vault lock, read between two lines.
#[derive(Debug, Default)]
pub struct ImportCancel(pub AtomicBool);

/// Shows the system "Open" dialog for a key file; the window gets its name and number of lines, never the path.
#[tauri::command]
#[specta::specta]
pub async fn pick_key_file(
    app: AppHandle,
    picked: State<'_, PickedKeyFile>,
) -> Result<Option<KeyFileInfo>, WalletError> {
    let chosen = app
        .dialog()
        .file()
        .add_filter(DIALOG_FILTER, &[KEY_FILE_EXTENSION])
        .blocking_pick_file()
        .and_then(|file| file.into_path().ok());
    pick_with(&picked, chosen)
}

/// Imports the chosen file; the window hears `ImportProgress` meanwhile. A refusal keeps the file chosen.
#[tauri::command]
#[specta::specta]
pub async fn import_key_file(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    picked: State<'_, PickedKeyFile>,
    cancel: State<'_, ImportCancel>,
) -> Result<ImportSummary, WalletError> {
    cancel.0.store(false, Ordering::SeqCst);
    let text = read_picked(&picked)?;
    let (outer, events) = vault.call(|v| {
        Ok(import_text_with(v, &text, &cancel.0, &mut |done, total| {
            let _ = ImportProgress { done, total }.emit(&app);
        }))
    });
    emit_events(&app, events);
    let summary = outer.map_err(WalletError::from).and_then(|inner| inner)?;
    picked.mark_imported();
    Ok(summary)
}

/// «Cancel» of the import dialog: the running import stops before its next line and stores nothing.
#[tauri::command]
#[specta::specta]
pub fn cancel_import(cancel: State<'_, ImportCancel>) {
    cancel.0.store(true, Ordering::SeqCst);
}

/// «Delete file» after an import: the core deletes the file it remembered and forgets it.
#[tauri::command]
#[specta::specta]
pub async fn delete_key_file(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    picked: State<'_, PickedKeyFile>,
) -> Result<(), WalletError> {
    let (outer, events) = vault.call(|v| Ok(delete_with(v, &picked)));
    emit_events(&app, events);
    outer.map_err(WalletError::from).and_then(|inner| inner)
}

/// «Keep file» or a closed dialog: the core forgets the chosen file.
#[tauri::command]
#[specta::specta]
pub fn forget_key_file(picked: State<'_, PickedKeyFile>) {
    picked.forget();
}
