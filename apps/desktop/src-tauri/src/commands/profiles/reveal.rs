//! «Show secret» of an account (P04, ADR 0071): the vault asks for the password again and shows the password or token
//! for 20 seconds (`reveal_visible_ms`); `RevealExpired` with the record id hides it, also on lock. A reveal and a
//! refusal are both logged by account id and service, never the login or the secret.

use tauri::{AppHandle, State};

use super::accounts::account_of;
use super::flow::{from_db, open_database};
use super::{ProfileError, run};
use crate::commands::{AppVault, RevealedKey, VaultHandle};
use crate::db::ActivityLog;
use crate::vault::{PasswordInput, VaultError};

pub fn reveal_account_with(
    vault: &mut AppVault,
    account_id: &str,
    password: String,
) -> Result<RevealedKey, ProfileError> {
    let database = open_database(vault)?;
    let account = account_of(&database, account_id)?;
    let record = account.secret_id.ok_or(ProfileError::NotFound)?;
    let shown = vault.reveal(record, &PasswordInput::new(password));
    let details = format!("account={account_id}; kind={}", account.kind);
    let log = |action: &str| {
        ActivityLog::new(database.clone())
            .append("profiles", action, &details)
            .map(|_| ())
            .map_err(from_db)
    };
    match shown {
        Err(VaultError::WrongPassword) => {
            log("reveal_denied")?;
            Err(ProfileError::WrongPassword)
        }
        Err(other) => Err(ProfileError::from(other)),
        Ok(shown) => {
            let value = std::str::from_utf8(shown.value.expose())
                .map_err(|_| ProfileError::Storage)?
                .to_owned();
            log("reveal_secret")?;
            Ok(RevealedKey {
                id: record.0,
                value,
                hide_after_ms: shown.hide_after_ms,
            })
        }
    }
}

/// Shows the password or token of an account after the password is entered again; `RevealExpired` with the same
/// `id` hides it.
#[tauri::command]
#[specta::specta]
pub async fn reveal_account_secret(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    account_id: String,
    password: String,
) -> Result<RevealedKey, ProfileError> {
    run(&app, &vault, |v| {
        reveal_account_with(v, &account_id, password)
    })
}
