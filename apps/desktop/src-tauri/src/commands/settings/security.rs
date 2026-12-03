//! The security section of the settings (S04, ADR 0100): the idle time before the vault locks itself, a new master
//! password and a new recovery key. The password is the way in, not the database key: a change wraps the same data
//! key again, so the records stay as they are. A new recovery key replaces the old one in the same file write, so
//! the old key stops working at once. The log keeps that it happened, never a password or a key.

use tauri::{AppHandle, Manager, State};

use crate::commands::recovery::IssuedRecoveryKey;
use crate::commands::vault::emit_events;
use crate::commands::{AppVault, VaultHandle};
use crate::db::{ActivityLog, Settings};
use crate::vault::{AutoLockMinutes, PasswordInput, VaultError};

/// The `app_settings` key of the idle time, in whole minutes.
pub const AUTO_LOCK_KEY: &str = "vault.auto_lock_minutes";

fn audit(vault: &mut AppVault, action: &str, details: &str) -> Result<(), VaultError> {
    ActivityLog::new(vault.store_mut().database())
        .append("vault", action, details)
        .map(|_| ())
        .map_err(|_| VaultError::Storage)
}

/// Sets the idle time and keeps it for the next unlock.
pub fn set_auto_lock_with(vault: &mut AppVault, minutes: u32) -> Result<(), VaultError> {
    vault.set_auto_lock(AutoLockMinutes::new(minutes)?)?;
    Settings::new(vault.store_mut().database())
        .set(AUTO_LOCK_KEY, &minutes.to_string())
        .map_err(|_| VaultError::Storage)
}

/// After an unlock: the idle time kept in the database, or the default when none is kept or it cannot be read.
pub fn apply_stored_auto_lock(vault: &mut AppVault) {
    let stored = Settings::new(vault.store_mut().database())
        .get(AUTO_LOCK_KEY)
        .ok()
        .flatten()
        .and_then(|text| text.parse::<u32>().ok())
        .and_then(|minutes| AutoLockMinutes::new(minutes).ok())
        .unwrap_or_default();
    let _ = vault.set_auto_lock(stored);
}

/// A new master password after the current one.
pub fn change_password_with(
    vault: &mut AppVault,
    current: String,
    new: String,
) -> Result<(), VaultError> {
    vault.change_password(&PasswordInput::new(current), &PasswordInput::new(new))?;
    audit(vault, "password", "envelope=password")
}

/// A new recovery key after the password; the old one stops working.
pub fn issue_recovery_key_with(
    vault: &mut AppVault,
    password: String,
) -> Result<IssuedRecoveryKey, VaultError> {
    let key = vault.recovery_key_issue(&PasswordInput::new(password))?;
    audit(vault, "recovery_key", "envelope=recovery")?;
    Ok(IssuedRecoveryKey::new(key.to_text()))
}

/// On unlock: the kept idle time is applied (the vault is free again when this runs).
pub fn load_auto_lock(app: &AppHandle) {
    let (_, events) = app.state::<VaultHandle>().call(|v| {
        apply_stored_auto_lock(v);
        Ok(())
    });
    drop(events);
}

#[tauri::command]
#[specta::specta]
pub async fn set_auto_lock_minutes(
    vault: State<'_, VaultHandle>,
    minutes: u32,
) -> Result<(), VaultError> {
    vault.call(|v| set_auto_lock_with(v, minutes)).0
}

/// Changes the master password; the window asks for the current one.
#[tauri::command]
#[specta::specta]
pub async fn change_password(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    current_password: String,
    new_password: String,
) -> Result<(), VaultError> {
    let (result, events) = vault.call(|v| change_password_with(v, current_password, new_password));
    emit_events(&app, events);
    result
}

/// Issues a new recovery key after the password and returns it once.
#[tauri::command]
#[specta::specta]
pub async fn issue_recovery_key(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    password: String,
) -> Result<IssuedRecoveryKey, VaultError> {
    let (result, events) = vault.call(|v| issue_recovery_key_with(v, password));
    emit_events(&app, events);
    result
}

#[cfg(test)]
#[path = "tests_security.rs"]
mod tests;
