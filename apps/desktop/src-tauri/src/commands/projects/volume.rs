//! The «Volume and fees» tab of a project (J2, J03): every profile with the transactions of its wallets in the
//! project's networks (every network when it has none), pending ones left out; volume and fees are the values the
//! transactions got at their first valuation (migration 0012), exact; the screen rounds them.

use serde::Serialize;
use specta::Type;
use tauri::{AppHandle, State};

use super::flow::{from_db, open_database};
use super::{ProjectError, run};
use crate::commands::wallets::UsdAmount;
use crate::commands::{AppVault, VaultHandle};
use crate::db::{ProjectVolumes, Projects, Usd};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct VolumeRow {
    pub profile_id: String,
    pub name: String,
    pub transactions: u32,
    /// `null`: none of its movements has a value.
    pub volume: Option<UsdAmount>,
    pub fees: Option<UsdAmount>,
    /// ISO UTC of its latest counted transaction.
    pub last: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProjectVolume {
    /// Every profile, by name.
    pub rows: Vec<VolumeRow>,
    pub transactions: u32,
    pub volume: Option<UsdAmount>,
    pub fees: Option<UsdAmount>,
}

fn amount(usd: Option<Usd>) -> Option<UsdAmount> {
    usd.map(|u| UsdAmount {
        raw: u.raw,
        decimals: u.decimals,
    })
}

pub fn volume_with(vault: &mut AppVault, project: &str) -> Result<ProjectVolume, ProjectError> {
    let database = open_database(vault)?;
    if !Projects::new(database.clone())
        .exists(project)
        .map_err(from_db)?
    {
        return Err(ProjectError::NotFound);
    }
    let volume = ProjectVolumes::new(database).of(project).map_err(from_db)?;
    Ok(ProjectVolume {
        rows: volume
            .rows
            .into_iter()
            .map(|r| VolumeRow {
                profile_id: r.profile_id,
                name: r.name,
                transactions: r.transactions,
                volume: amount(r.volume),
                fees: amount(r.fees),
                last: r.last,
            })
            .collect(),
        transactions: volume.transactions,
        volume: amount(volume.volume),
        fees: amount(volume.fees),
    })
}

/// The volume and fees of every profile of the project.
#[tauri::command]
#[specta::specta]
pub async fn project_volume(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    project_id: String,
) -> Result<ProjectVolume, ProjectError> {
    run(&app, &vault, |v| volume_with(v, &project_id))
}
