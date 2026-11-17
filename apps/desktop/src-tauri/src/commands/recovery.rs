//! The first-run commands (A01, ADR 0030). `create_vault` returns the recovery key once: the second command that
//! returns a secret after `reveal_secret`. The core keeps the same key in the session only to write it into the
//! file the person picks in the system "Save as" dialog; the interface passes neither a path nor the key back.

use std::fmt;
use std::io::Write;
use std::path::Path;

use serde::{Serialize, Serializer};
use specta::Type;
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;
use zeroize::Zeroizing;

use super::VaultHandle;
use super::vault::{AppVault, emit_events};
use crate::vault::{PasswordInput, RecoveryKeyInput, VaultError};

/// The name the "Save as" dialog suggests: a file name, not interface text.
const KEY_FILE_NAME: &str = "obsyd-recovery-key.txt";

/// The recovery key of a new vault, handed to the interface once. The core's copy is wiped when it is dropped.
#[derive(Type)]
pub struct IssuedRecoveryKey {
    #[specta(type = String)]
    value: Zeroizing<String>,
}

impl IssuedRecoveryKey {
    pub fn new(value: Zeroizing<String>) -> Self {
        Self { value }
    }
}

impl fmt::Debug for IssuedRecoveryKey {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("IssuedRecoveryKey")
            .field("value", &"<redacted>")
            .finish()
    }
}

/// `{ "value": "OBSYD-…" }`, written by hand: a serde attribute on the field would split the generated type.
impl Serialize for IssuedRecoveryKey {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        use serde::ser::SerializeStruct;
        let mut out = serializer.serialize_struct("IssuedRecoveryKey", 1)?;
        out.serialize_field("value", self.value.as_str())?;
        out.end()
    }
}

/// What became of "Save to file": written, or the person closed the dialog (nothing is written then).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum SaveOutcome {
    Saved,
    Cancelled,
}

/// Creates the vault with a recovery key, keeps the key for the file step and returns its text.
pub(super) fn create_with_key(
    vault: &mut AppVault,
    password: String,
) -> Result<IssuedRecoveryKey, VaultError> {
    let key = vault.create_with_recovery_key(&PasswordInput::new(password))?;
    let text = key.to_text();
    vault.hold_recovery_key(key)?;
    Ok(IssuedRecoveryKey::new(text))
}

/// Opens the locked vault with the typed key and a new password, and keeps the new key for the file step (ADR 0031).
pub(super) fn recover_with_key(
    vault: &mut AppVault,
    typed_key: String,
    new_password: String,
) -> Result<IssuedRecoveryKey, VaultError> {
    let key = vault.recover(
        &RecoveryKeyInput::new(typed_key),
        &PasswordInput::new(new_password),
    )?;
    let text = key.to_text();
    vault.hold_recovery_key(key)?;
    Ok(IssuedRecoveryKey::new(text))
}

/// Writes the key and a new line, replacing the file; on unix only its owner may read it.
pub(super) fn write_key_file(path: &Path, text: &str) -> std::io::Result<()> {
    let mut file = std::fs::OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(true)
        .open(path)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        file.set_permissions(std::fs::Permissions::from_mode(0o600))?;
    }
    file.write_all(text.as_bytes())?;
    file.write_all(b"\n")?;
    file.sync_all()
}

#[tauri::command]
#[specta::specta]
pub async fn create_vault(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    password: String,
) -> Result<IssuedRecoveryKey, VaultError> {
    let (result, events) = vault.call(|v| create_with_key(v, password));
    emit_events(&app, events);
    result
}

/// Signs in with the recovery key: a new master password and a new recovery key, shown once (ADR 0031). The third
/// command that returns a secret. A wrong key is one refusal, whatever is wrong with it.
#[tauri::command]
#[specta::specta]
pub async fn recover_vault(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    key: String,
    new_password: String,
) -> Result<IssuedRecoveryKey, VaultError> {
    let (result, events) = vault.call(|v| recover_with_key(v, key, new_password));
    emit_events(&app, events);
    result
}

/// Shows the system "Save as" dialog and writes the held key into the chosen file. The vault lock is not held
/// while the dialog is open.
#[tauri::command]
#[specta::specta]
pub async fn save_recovery_key(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
) -> Result<SaveOutcome, VaultError> {
    vault.call(|v| v.held_recovery_key_text().map(|_| ())).0?;
    let chosen = app
        .dialog()
        .file()
        .set_file_name(KEY_FILE_NAME)
        .blocking_save_file();
    let Some(path) = chosen.and_then(|file| file.into_path().ok()) else {
        return Ok(SaveOutcome::Cancelled);
    };
    let text = vault.call(|v| v.held_recovery_key_text()).0?;
    write_key_file(&path, &text).map_err(|_| VaultError::Storage)?;
    Ok(SaveOutcome::Saved)
}

/// The person finished the step ("Continue"): the core wipes the held key.
#[tauri::command]
#[specta::specta]
pub async fn forget_recovery_key(vault: State<'_, VaultHandle>) -> Result<(), VaultError> {
    vault
        .call(|v| {
            v.forget_recovery_key();
            Ok(())
        })
        .0
}
