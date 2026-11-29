//! Creating, moving and deleting profiles (P02, ADR 0069). A move or a deletion is one transaction: an unknown id
//! or a profile of a running run changes nothing. A deleted profile's wallets go to the pool (`ON DELETE SET
//! NULL`); its accounts go with it and the vault deletes their secrets. The log keeps counts only, never a name.

use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::{AppHandle, State};

use super::flow::{from_db, group_name, open_database};
use super::{ProfileError, run};
use crate::commands::{AppVault, VaultHandle};
use crate::db::{ActivityLog, Database, DeletionCounts, NewProfile, Profiles, Proxies, Runs};

const AUDIT_CATEGORY: &str = "profiles";

/// «New profile»: a name, a group or none, a proxy of the list or none (P05), a note.
#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NewProfileRequest {
    pub name: String,
    pub group_id: Option<String>,
    pub proxy_id: Option<String>,
    pub notes: String,
}

/// «Edit profile» (P04): name, group, proxy (P05) and note at once.
#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProfileEdit {
    pub profile_id: String,
    pub name: String,
    pub group_id: Option<String>,
    pub proxy_id: Option<String>,
    pub notes: String,
}

/// Profiles for one group, or for none when `group_id` is `null`.
#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MoveProfiles {
    pub profile_ids: Vec<String>,
    pub group_id: Option<String>,
}

/// What «Delete» takes or moves, for its confirmation: profiles, wallets that go to the pool, accounts and
/// their secrets (passwords and tokens).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProfileDeletion {
    pub profiles: u32,
    pub wallets: u32,
    pub accounts: u32,
    pub passwords: u32,
    pub tokens: u32,
}

fn audit(database: &Database, action: &str, details: &str) -> Result<(), ProfileError> {
    ActivityLog::new(database.clone())
        .append(AUDIT_CATEGORY, action, details)
        .map(|_| ())
        .map_err(from_db)
}

fn require_group(profiles: &Profiles, group_id: Option<&str>) -> Result<(), ProfileError> {
    match group_id {
        Some(id) if !profiles.group_exists(id).map_err(from_db)? => Err(ProfileError::NotFound),
        _ => Ok(()),
    }
}

/// A proxy of the list, or none; an unknown one is `NotFound`.
fn require_proxy(database: &Database, proxy_id: Option<&str>) -> Result<(), ProfileError> {
    match proxy_id {
        Some(id) => Proxies::new(database.clone())
            .get(id)
            .map(|_| ())
            .map_err(from_db),
        None => Ok(()),
    }
}

fn yes_no(value: bool) -> &'static str {
    if value { "yes" } else { "no" }
}

pub fn create_profile_with(
    vault: &mut AppVault,
    request: &NewProfileRequest,
) -> Result<String, ProfileError> {
    let database = open_database(vault)?;
    let name = group_name(&request.name)?;
    let profiles = Profiles::new(database.clone());
    require_group(&profiles, request.group_id.as_deref())?;
    require_proxy(&database, request.proxy_id.as_deref())?;
    let batch = database.begin_batch().map_err(from_db)?;
    let id = profiles
        .create(NewProfile {
            label: name.to_owned(),
            group_id: request.group_id.clone(),
            proxy_id: request.proxy_id.clone(),
            notes: request.notes.clone(),
        })
        .map_err(from_db)?;
    let group = yes_no(request.group_id.is_some());
    let proxy = yes_no(request.proxy_id.is_some());
    audit(
        &database,
        "create",
        &format!("group={group}; proxy={proxy}"),
    )?;
    batch.commit().map_err(from_db)?;
    Ok(id)
}

/// Saves name, group and note; the log keeps whether there is a group and the length of the note.
pub fn update_profile_with(vault: &mut AppVault, edit: &ProfileEdit) -> Result<(), ProfileError> {
    let database = open_database(vault)?;
    let name = group_name(&edit.name)?;
    let profiles = Profiles::new(database.clone());
    require_group(&profiles, edit.group_id.as_deref())?;
    require_proxy(&database, edit.proxy_id.as_deref())?;
    let batch = database.begin_batch().map_err(from_db)?;
    profiles
        .update(
            &edit.profile_id,
            name,
            edit.group_id.as_deref(),
            &edit.notes,
        )
        .map_err(from_db)?;
    Proxies::new(database.clone())
        .assign(&edit.profile_id, edit.proxy_id.as_deref())
        .map_err(from_db)?;
    let group = yes_no(edit.group_id.is_some());
    let proxy = yes_no(edit.proxy_id.is_some());
    let chars = edit.notes.chars().count();
    let details = format!(
        "profile={}; group={group}; proxy={proxy}; chars={chars}",
        edit.profile_id
    );
    audit(&database, "edit", &details)?;
    batch.commit().map_err(from_db)
}

pub fn move_profiles_with(
    vault: &mut AppVault,
    request: &MoveProfiles,
) -> Result<(), ProfileError> {
    let database = open_database(vault)?;
    let profiles = Profiles::new(database.clone());
    require_group(&profiles, request.group_id.as_deref())?;
    let batch = database.begin_batch().map_err(from_db)?;
    for id in &request.profile_ids {
        profiles
            .set_group(id, request.group_id.as_deref())
            .map_err(from_db)?;
    }
    let to = if request.group_id.is_some() {
        "group"
    } else {
        "none"
    };
    let details = format!("count={}; to={to}", request.profile_ids.len());
    audit(&database, "move", &details)?;
    batch.commit().map_err(from_db)
}

fn counts_of(profiles: &Profiles, ids: &[String]) -> Result<DeletionCounts, ProfileError> {
    let mut total = DeletionCounts::default();
    for id in ids {
        let counts = profiles.deletion_counts(id).map_err(from_db)?;
        total.wallets += counts.wallets;
        total.accounts += counts.accounts;
        total.passwords += counts.passwords;
        total.tokens += counts.tokens;
    }
    Ok(total)
}

pub fn deletion_with(
    vault: &mut AppVault,
    ids: &[String],
) -> Result<ProfileDeletion, ProfileError> {
    let database = open_database(vault)?;
    let counts = counts_of(&Profiles::new(database), ids)?;
    Ok(ProfileDeletion {
        profiles: u32::try_from(ids.len()).unwrap_or(u32::MAX),
        wallets: counts.wallets,
        accounts: counts.accounts,
        passwords: counts.passwords,
        tokens: counts.tokens,
    })
}

/// Deletes the profiles, all or none: their wallets go to the pool, their accounts and the accounts' secrets go, and
/// then their browser folders.
pub fn delete_profiles_with(vault: &mut AppVault, ids: &[String]) -> Result<(), ProfileError> {
    let database = open_database(vault)?;
    let busy = Runs::new(database.clone())
        .busy_profiles(ids)
        .map_err(from_db)?;
    if !busy.is_empty() {
        return Err(ProfileError::InActiveRun);
    }
    let profiles = Profiles::new(database.clone());
    let counts = counts_of(&profiles, ids)?;
    let batch = database.begin_batch().map_err(from_db)?;
    let mut secrets = 0;
    for id in ids {
        let records = profiles.account_secrets(id).map_err(from_db)?;
        profiles.delete(id).map_err(from_db)?;
        for record in records {
            vault.delete_secret(record)?;
            secrets += 1;
        }
    }
    let details = format!(
        "count={}; wallets={}; accounts={}; secrets={secrets}",
        ids.len(),
        counts.wallets,
        counts.accounts
    );
    audit(&database, "delete", &details)?;
    batch.commit().map_err(from_db)?;
    // Their browser folders (PL03) hold cookies and sessions OBSYD does not encrypt: they go once the rows are gone.
    // A folder that cannot be removed now (a file still held open) goes with the next wipe of the vault.
    for id in ids {
        let _ = vault.store_mut().remove_browser_profile(id);
    }
    Ok(())
}

/// «Create profile»: returns the id of the new profile.
#[tauri::command]
#[specta::specta]
pub async fn create_profile(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    request: NewProfileRequest,
) -> Result<String, ProfileError> {
    run(&app, &vault, |v| create_profile_with(v, &request))
}

/// «Save» of «Edit profile».
#[tauri::command]
#[specta::specta]
pub async fn update_profile(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    request: ProfileEdit,
) -> Result<(), ProfileError> {
    run(&app, &vault, |v| update_profile_with(v, &request))
}

/// «Move to group»: the profiles go to one group or to none, all or none of them.
#[tauri::command]
#[specta::specta]
pub async fn move_profiles(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    request: MoveProfiles,
) -> Result<(), ProfileError> {
    run(&app, &vault, |v| move_profiles_with(v, &request))
}

/// What deleting the profiles would take or move, for the confirmation.
#[tauri::command]
#[specta::specta]
pub async fn profile_deletion(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    profile_ids: Vec<String>,
) -> Result<ProfileDeletion, ProfileError> {
    run(&app, &vault, |v| deletion_with(v, &profile_ids))
}

/// «Delete profiles»: all or none; their wallets stay in the pool. This cannot be undone.
#[tauri::command]
#[specta::specta]
pub async fn delete_profiles(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    profile_ids: Vec<String>,
) -> Result<(), ProfileError> {
    run(&app, &vault, |v| delete_profiles_with(v, &profile_ids))
}
