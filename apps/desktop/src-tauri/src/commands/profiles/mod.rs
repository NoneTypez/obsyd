//! Profiles and their groups for the profiles screen (P01, ADR 0042): the list, the groups with their counts (read
//! apart, so the group panel stands while the list loads) and the group commands. Deleting a group keeps its profiles. The window filters, searches, sorts and rounds.
//! Creating, moving and deleting profiles (P02) live in `manage`; the page of one profile (P03) in `page`.

mod accounts;
#[cfg(test)]
mod accounts_tests;
mod flow;
mod manage;
#[cfg(test)]
mod manage_tests;
mod page;
#[cfg(test)]
mod page_tests;
mod reveal;
#[cfg(test)]
mod tests;

use serde::Serialize;
use specta::Type;
use tauri::{AppHandle, State};

pub use accounts::{
    AccountChange, NewAccountRequest, add_account_with, add_profile_account,
    delete_profile_account, remove_account_with, update_account_with, update_profile_account,
};
pub use flow::{create_group_with, delete_group_with, groups_with, list_with, rename_group_with};
pub use manage::{
    MoveProfiles, NewProfileRequest, ProfileDeletion, ProfileEdit, create_profile,
    create_profile_with, delete_profiles, delete_profiles_with, deletion_with, move_profiles,
    move_profiles_with, profile_deletion, update_profile, update_profile_with,
};
pub use page::{
    BrowserProfileInfo, ProfileAccountRow, ProfilePage, ProfileProjectRow, ProfileProxyInfo,
    ProfileWalletRow, profile_page, profile_page_with, save_notes_with, save_profile_notes,
};
pub use reveal::{reveal_account_secret, reveal_account_with};

use crate::commands::vault::emit_events;
use crate::commands::{AppVault, UsdAmount, VaultHandle};
use crate::db::ProxyCheck;
use crate::vault::VaultError;

/// The proxy of a profile as the list shows it: none, never checked, or the result of its last check (P05).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum ProxyState {
    None,
    Unchecked,
    Ok,
    Fail,
}

/// The state of a profile's proxy from whether it has one and its last check.
pub(crate) fn proxy_state(has_proxy: bool, check: Option<ProxyCheck>) -> ProxyState {
    match (has_proxy, check) {
        (false, _) => ProxyState::None,
        (true, None) => ProxyState::Unchecked,
        (true, Some(check)) if check.ok => ProxyState::Ok,
        (true, Some(_)) => ProxyState::Fail,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TaskProgress {
    pub done: u32,
    /// `0`: no tasks.
    pub total: u32,
}

/// One profile of the list.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProfileRow {
    pub id: String,
    pub name: String,
    /// `null`: no group.
    pub group_id: Option<String>,
    /// The stored network of each kind of its wallets (`evm`…), once each.
    pub chains: Vec<String>,
    /// Its wallets by id, in the order they were made: what a transfer of the profile acts on (P06). No address.
    pub wallet_ids: Vec<String>,
    pub proxy: ProxyState,
    /// The sum of the valued balances of its wallets; `null` before any is valued.
    pub usd: Option<UsdAmount>,
    pub tasks: TaskProgress,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GroupRow {
    pub id: String,
    pub name: String,
    pub count: u32,
}

/// The group panel: the groups with their counts. Read apart from the list, so the panel stands while the list
/// loads or fails (the reference shows it so).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProfileGroups {
    /// In the order they were made.
    pub groups: Vec<GroupRow>,
    /// Profiles without a group.
    pub ungrouped: u32,
    /// All profiles.
    pub total: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum ProfileError {
    Locked,
    /// A group name is empty once the spaces around it are cut.
    NameEmpty,
    /// Another group has this name.
    NameTaken,
    NotFound,
    /// A profile has an item in a running run (P02); nothing was deleted.
    InActiveRun,
    /// An account login is empty once the spaces around it are cut (P04).
    LoginEmpty,
    /// The profile already has an account of this service with this login (P04).
    AccountTaken,
    /// The master password given to show a secret is wrong (P04).
    WrongPassword,
    /// No such account (P04).
    UnknownAccount,
    Storage,
}

impl From<VaultError> for ProfileError {
    fn from(error: VaultError) -> Self {
        match error {
            VaultError::Locked => Self::Locked,
            VaultError::WrongPassword => Self::WrongPassword,
            _ => Self::Storage,
        }
    }
}

pub(super) type Flow<T> = fn(&mut AppVault) -> Result<T, ProfileError>;

pub(super) fn run<T>(
    app: &AppHandle,
    vault: &VaultHandle,
    flow: impl FnOnce(&mut AppVault) -> Result<T, ProfileError>,
) -> Result<T, ProfileError> {
    let (outer, events) = vault.call(|v| Ok(flow(v)));
    emit_events(app, events);
    outer.map_err(ProfileError::from).and_then(|inner| inner)
}

/// Every profile with its group, networks, proxy, value and task progress, in the order they were made.
#[tauri::command]
#[specta::specta]
pub async fn list_profiles(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
) -> Result<Vec<ProfileRow>, ProfileError> {
    let flow: Flow<Vec<ProfileRow>> = list_with;
    run(&app, &vault, flow)
}

/// The groups with their counts, the profiles without a group and all profiles.
#[tauri::command]
#[specta::specta]
pub async fn list_profile_groups(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
) -> Result<ProfileGroups, ProfileError> {
    let flow: Flow<ProfileGroups> = groups_with;
    run(&app, &vault, flow)
}

/// A new group; returns its id.
#[tauri::command]
#[specta::specta]
pub async fn create_profile_group(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    name: String,
) -> Result<String, ProfileError> {
    run(&app, &vault, |v| create_group_with(v, &name))
}

#[tauri::command]
#[specta::specta]
pub async fn rename_profile_group(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    id: String,
    name: String,
) -> Result<(), ProfileError> {
    run(&app, &vault, |v| rename_group_with(v, &id, &name))
}

/// Deletes a group; its profiles stay, without a group.
#[tauri::command]
#[specta::specta]
pub async fn delete_profile_group(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    id: String,
) -> Result<(), ProfileError> {
    run(&app, &vault, |v| delete_group_with(v, &id))
}
