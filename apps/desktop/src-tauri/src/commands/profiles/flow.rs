//! The flows behind the profile commands (P01, ADR 0042): the list for the screen and the group changes.

use super::{GroupRow, ProfileError, ProfileGroups, ProfileRow, ProxyState, TaskProgress};
use crate::commands::{AppVault, UsdAmount};
use crate::db::{Database, DbError, ProfileOverview, ProfileSummary, Profiles, Violation};
use crate::vault::VaultState;

pub(super) fn from_db(error: DbError) -> ProfileError {
    match error {
        DbError::Closed => ProfileError::Locked,
        DbError::NotFound => ProfileError::NotFound,
        DbError::Violation(Violation::GroupNameTaken) => ProfileError::NameTaken,
        DbError::Violation(Violation::AccountTaken) => ProfileError::AccountTaken,
        _ => ProfileError::Storage,
    }
}

/// The database of an unlocked vault (an idle vault locks itself here first).
pub(super) fn open_database(vault: &mut AppVault) -> Result<Database, ProfileError> {
    match vault.status().map_err(ProfileError::from)? {
        VaultState::Unlocked => Ok(vault.store_mut().database()),
        _ => Err(ProfileError::Locked),
    }
}

/// A group name without the spaces around it; an empty one is refused.
pub(super) fn group_name(name: &str) -> Result<&str, ProfileError> {
    let name = name.trim();
    if name.is_empty() {
        Err(ProfileError::NameEmpty)
    } else {
        Ok(name)
    }
}

impl From<ProfileSummary> for ProfileRow {
    fn from(summary: ProfileSummary) -> Self {
        Self {
            id: summary.id,
            name: summary.label,
            group_id: summary.group_id,
            chains: summary.chains,
            // No check result is stored yet: a set proxy is «not checked» until the proxy check (PR-09).
            proxy: if summary.has_proxy {
                ProxyState::Unchecked
            } else {
                ProxyState::None
            },
            usd: summary.usd.map(|usd| UsdAmount {
                raw: usd.raw,
                decimals: usd.decimals,
            }),
            tasks: TaskProgress {
                done: summary.tasks_done,
                total: summary.tasks_total,
            },
        }
    }
}

pub fn list_with(vault: &mut AppVault) -> Result<Vec<ProfileRow>, ProfileError> {
    let list = ProfileOverview::new(open_database(vault)?)
        .list()
        .map_err(from_db)?;
    Ok(list.into_iter().map(ProfileRow::from).collect())
}

pub fn groups_with(vault: &mut AppVault) -> Result<ProfileGroups, ProfileError> {
    let counts = ProfileOverview::new(open_database(vault)?)
        .groups()
        .map_err(from_db)?;
    let groups = counts
        .groups
        .into_iter()
        .map(|g| GroupRow {
            id: g.id,
            name: g.name,
            count: g.count,
        })
        .collect();
    Ok(ProfileGroups {
        groups,
        ungrouped: counts.ungrouped,
        total: counts.total,
    })
}

pub fn create_group_with(vault: &mut AppVault, name: &str) -> Result<String, ProfileError> {
    let database = open_database(vault)?;
    let name = group_name(name)?;
    Profiles::new(database).create_group(name).map_err(from_db)
}

pub fn rename_group_with(vault: &mut AppVault, id: &str, name: &str) -> Result<(), ProfileError> {
    let database = open_database(vault)?;
    let name = group_name(name)?;
    Profiles::new(database)
        .rename_group(id, name)
        .map_err(from_db)
}

/// The profiles of the group stay, without a group.
pub fn delete_group_with(vault: &mut AppVault, id: &str) -> Result<(), ProfileError> {
    let database = open_database(vault)?;
    Profiles::new(database).delete_group(id).map_err(from_db)
}
