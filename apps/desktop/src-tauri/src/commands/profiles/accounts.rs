//! Accounts of a profile (P04, ADR 0071): a service, a login and a password or token. The secret comes in once, goes
//! straight into the vault and never comes back except through the reveal after the password (`reveal.rs`). Each
//! change is one transaction with its vault record; the log keeps the profile, the service and whether a secret was
//! written, never the login or the secret.

use serde::Deserialize;
use specta::Type;
use tauri::{AppHandle, State};
use zeroize::Zeroizing;

use super::flow::{from_db, open_database};
use super::{ProfileError, run};
use crate::commands::{AppVault, VaultHandle};
use crate::db::{
    Account, ActivityLog, Database, DbError, NewAccount, ProfileAccounts, Profiles, Runs,
};
use crate::vault::{SecretBytes, SecretId, SecretKind};

/// The services of the schema; the window calls `other` «misc» in its catalog.
const SERVICES: [&str; 7] = [
    "twitter", "discord", "telegram", "github", "email", "phone", "other",
];

/// «Add account»: the secret is optional; an empty one stores nothing.
#[derive(Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NewAccountRequest {
    pub profile_id: String,
    pub kind: String,
    pub login: String,
    pub secret: Option<String>,
}

/// «Edit account»: `secret` `null` (or empty) keeps the stored one; a new one replaces it.
#[derive(Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AccountChange {
    pub account_id: String,
    pub kind: String,
    pub login: String,
    pub secret: Option<String>,
}

impl std::fmt::Debug for NewAccountRequest {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("NewAccountRequest")
            .field("profile_id", &self.profile_id)
            .field("kind", &self.kind)
            .field("secret", &"<redacted>")
            .finish_non_exhaustive()
    }
}

impl std::fmt::Debug for AccountChange {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("AccountChange")
            .field("account_id", &self.account_id)
            .field("kind", &self.kind)
            .field("secret", &"<redacted>")
            .finish_non_exhaustive()
    }
}

/// The record kind of a service's secret (Q87 item 5, ADR 0071): Discord and GitHub keep a token, the rest a password.
pub(super) fn record_kind(service: &str) -> SecretKind {
    match service {
        "discord" | "github" => SecretKind::ServiceApiKey,
        _ => SecretKind::AccountPassword,
    }
}

fn service_of(kind: &str) -> Result<&'static str, ProfileError> {
    SERVICES
        .into_iter()
        .find(|known| *known == kind)
        .ok_or(ProfileError::Storage)
}

fn login_of(login: &str) -> Result<&str, ProfileError> {
    let login = login.trim();
    if login.is_empty() {
        Err(ProfileError::LoginEmpty)
    } else {
        Ok(login)
    }
}

/// The account row; an unknown id is `UnknownAccount`.
pub(super) fn account_of(database: &Database, id: &str) -> Result<Account, ProfileError> {
    match ProfileAccounts::new(database.clone()).get(id) {
        Err(DbError::NotFound) => Err(ProfileError::UnknownAccount),
        other => other.map_err(from_db),
    }
}

/// Moves the secret into a vault record of the service's kind; nothing for an empty one.
fn store(
    vault: &mut AppVault,
    service: &str,
    mut secret: Zeroizing<String>,
) -> Result<Option<SecretId>, ProfileError> {
    if secret.is_empty() {
        return Ok(None);
    }
    let bytes = SecretBytes::new(std::mem::take(&mut *secret).into_bytes());
    Ok(Some(vault.put(record_kind(service), bytes)?))
}

fn audit(
    database: &Database,
    action: &str,
    profile: &str,
    service: &str,
    secret: bool,
) -> Result<(), ProfileError> {
    let secret = if secret { "yes" } else { "no" };
    let details = format!("profile={profile}; kind={service}; secret={secret}");
    ActivityLog::new(database.clone())
        .append("profiles", action, &details)
        .map(|_| ())
        .map_err(from_db)
}

pub fn add_account_with(
    vault: &mut AppVault,
    request: NewAccountRequest,
) -> Result<String, ProfileError> {
    let secret = Zeroizing::new(request.secret.unwrap_or_default());
    let database = open_database(vault)?;
    let service = service_of(&request.kind)?;
    let login = login_of(&request.login)?;
    Profiles::new(database.clone())
        .get(&request.profile_id)
        .map_err(from_db)?;
    let batch = database.begin_batch().map_err(from_db)?;
    let secret_id = store(vault, service, secret)?;
    let id = ProfileAccounts::new(database.clone())
        .add(NewAccount {
            profile_id: request.profile_id.clone(),
            kind: service.to_owned(),
            login: login.to_owned(),
            secret_id,
        })
        .map_err(from_db)?;
    audit(
        &database,
        "account_add",
        &request.profile_id,
        service,
        secret_id.is_some(),
    )?;
    batch.commit().map_err(from_db)?;
    Ok(id)
}

pub fn update_account_with(
    vault: &mut AppVault,
    request: AccountChange,
) -> Result<(), ProfileError> {
    let secret = Zeroizing::new(request.secret.unwrap_or_default());
    let database = open_database(vault)?;
    let account = account_of(&database, &request.account_id)?;
    let service = service_of(&request.kind)?;
    let login = login_of(&request.login)?;
    let accounts = ProfileAccounts::new(database.clone());
    let batch = database.begin_batch().map_err(from_db)?;
    accounts
        .update(&account.id, service, login)
        .map_err(from_db)?;
    let new = store(vault, service, secret)?;
    if let Some(new) = new {
        accounts
            .set_secret(&account.id, Some(new))
            .map_err(from_db)?;
        if let Some(old) = account.secret_id {
            vault.delete_secret(old)?;
        }
    }
    audit(
        &database,
        "account_edit",
        &account.profile_id,
        service,
        new.is_some(),
    )?;
    batch.commit().map_err(from_db)
}

/// Removes the account and its record; refused while its profile has an item in a running run.
pub fn remove_account_with(vault: &mut AppVault, id: &str) -> Result<(), ProfileError> {
    let database = open_database(vault)?;
    let account = account_of(&database, id)?;
    let busy = Runs::new(database.clone())
        .busy_profiles(std::slice::from_ref(&account.profile_id))
        .map_err(from_db)?;
    if !busy.is_empty() {
        return Err(ProfileError::InActiveRun);
    }
    let batch = database.begin_batch().map_err(from_db)?;
    ProfileAccounts::new(database.clone())
        .delete(id)
        .map_err(from_db)?;
    if let Some(record) = account.secret_id {
        vault.delete_secret(record)?;
    }
    let stored = account.secret_id.is_some();
    audit(
        &database,
        "account_remove",
        &account.profile_id,
        &account.kind,
        stored,
    )?;
    batch.commit().map_err(from_db)
}

/// «Add account»: returns the id of the new account. The secret goes into the vault only.
#[tauri::command]
#[specta::specta]
pub async fn add_profile_account(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    request: NewAccountRequest,
) -> Result<String, ProfileError> {
    run(&app, &vault, |v| add_account_with(v, request))
}

/// «Save account»: a new service and login, and a new secret when one is given.
#[tauri::command]
#[specta::specta]
pub async fn update_profile_account(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    request: AccountChange,
) -> Result<(), ProfileError> {
    run(&app, &vault, |v| update_account_with(v, request))
}

/// «Remove»: the account and its password or token go. This cannot be undone.
#[tauri::command]
#[specta::specta]
pub async fn delete_profile_account(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    account_id: String,
) -> Result<(), ProfileError> {
    run(&app, &vault, |v| remove_account_with(v, &account_id))
}
