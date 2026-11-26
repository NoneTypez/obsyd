//! The progress tab and «Mark done manually» of a project (PJ-05, J03): every profile against every task, unfinished
//! profiles first and by name, with the profiles' wallets in the project's networks; a mark names a profile or one
//! of its wallets (a pool wallet has no profile and is refused), a second mark of the same target adds nothing.
//! Each mark is one transaction with a log line of ids, never a label or a name.

use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::{AppHandle, State};

use super::flow::{audit, from_db, open_database};
use super::{ProjectError, run};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::commands::{AppVault, ChainKey, VaultHandle, iso_utc};
use crate::db::{DbError, MatrixWallet, ProjectMarks, Projects, Violation};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProgressTask {
    pub id: String,
    pub label: String,
}

/// One profile of the matrix: the ids of the tasks it has done, in the order of the checklist.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProgressRow {
    pub profile_id: String,
    pub name: String,
    pub done: Vec<String>,
}

/// A wallet a mark can name: a profile's wallet in one of the project's networks.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MarkWallet {
    pub id: String,
    pub profile_id: String,
    pub chain: ChainKey,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProgressMatrix {
    pub tasks: Vec<ProgressTask>,
    /// Unfinished profiles first, then by name.
    pub rows: Vec<ProgressRow>,
    pub wallets: Vec<MarkWallet>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum MarkTarget {
    Profile { id: String },
    Wallet { id: String },
}

/// What «Mark done» sends.
#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MarkDone {
    pub task_id: String,
    pub target: MarkTarget,
}

/// `added: false`: the same mark already existed and nothing changed.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MarkResult {
    pub added: bool,
}

fn now() -> String {
    let ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| u64::try_from(d.as_millis()).unwrap_or(u64::MAX));
    iso_utc(ms)
}

fn wallet_of(wallet: MatrixWallet) -> Option<MarkWallet> {
    let chain = ChainKey::ALL
        .into_iter()
        .find(|c| c.stored() == wallet.chain_key)?;
    Some(MarkWallet {
        id: wallet.id,
        profile_id: wallet.profile_id,
        chain,
    })
}

pub fn progress_with(vault: &mut AppVault, project: &str) -> Result<ProgressMatrix, ProjectError> {
    let database = open_database(vault)?;
    if !Projects::new(database.clone())
        .exists(project)
        .map_err(from_db)?
    {
        return Err(ProjectError::NotFound);
    }
    let matrix = ProjectMarks::new(database)
        .matrix(project)
        .map_err(from_db)?;
    Ok(ProgressMatrix {
        tasks: matrix
            .tasks
            .into_iter()
            .map(|t| ProgressTask {
                id: t.id,
                label: t.label,
            })
            .collect(),
        rows: matrix
            .rows
            .into_iter()
            .map(|r| ProgressRow {
                profile_id: r.profile_id,
                name: r.name,
                done: r.done,
            })
            .collect(),
        wallets: matrix.wallets.into_iter().filter_map(wallet_of).collect(),
    })
}

/// The profile and the wallet a target names.
fn resolve(
    marks: &ProjectMarks,
    target: &MarkTarget,
) -> Result<(String, Option<String>), ProjectError> {
    match target {
        MarkTarget::Profile { id } => Ok((id.clone(), None)),
        MarkTarget::Wallet { id } => match marks.owner_of(id).map_err(from_db)? {
            None => Err(ProjectError::NotFound),
            Some(None) => Err(ProjectError::WalletWithoutProfile),
            Some(Some(profile)) => Ok((profile, Some(id.clone()))),
        },
    }
}

pub fn mark_with(
    vault: &mut AppVault,
    request: &MarkDone,
    now: &str,
) -> Result<MarkResult, ProjectError> {
    let database = open_database(vault)?;
    let marks = ProjectMarks::new(database.clone());
    let (profile, wallet) = resolve(&marks, &request.target)?;
    let project = crate::db::ProjectTasks::new(database.clone())
        .project_of(&request.task_id)
        .map_err(from_db)?
        .ok_or(ProjectError::NotFound)?;
    let batch = database.begin_batch().map_err(from_db)?;
    let added = marks
        .mark(&request.task_id, &profile, wallet.as_deref(), now)
        .map_err(|error| match error {
            DbError::Violation(Violation::ForeignKey) => ProjectError::NotFound,
            other => from_db(other),
        })?;
    let details = format!(
        "project={project}; task={}; profile={profile}; wallet={}; added={}",
        request.task_id,
        if wallet.is_some() { "yes" } else { "no" },
        if added { "yes" } else { "no" },
    );
    audit(&database, "task_mark", &details)?;
    batch.commit().map_err(from_db)?;
    Ok(MarkResult { added })
}

/// The progress tab: every profile against every task, and the wallets a mark can name.
#[tauri::command]
#[specta::specta]
pub async fn project_progress(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    project_id: String,
) -> Result<ProgressMatrix, ProjectError> {
    run(&app, &vault, |v| progress_with(v, &project_id))
}

/// «Mark done»: the task done for a profile or one of its wallets, without running a plugin.
#[tauri::command]
#[specta::specta]
pub async fn mark_task_done(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    request: MarkDone,
) -> Result<MarkResult, ProjectError> {
    run(&app, &vault, |v| mark_with(v, &request, &now()))
}
