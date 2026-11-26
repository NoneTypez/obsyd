//! Projects for the projects screen (J01, ADR 0074): the list, «New project», «Edit project» and «Delete
//! project». A name is trimmed and must not be empty; networks are the families the core holds keys for, once
//! each. Deleting takes the tasks, networks and marks; a project with runs stays (`HasRuns`). The log keeps the
//! id, the status and counts, never a name or a description. The window filters, searches and sorts.

mod flow;
mod notes;
mod progress;
#[cfg(test)]
mod progress_tests;
mod tasks;
#[cfg(test)]
mod tasks_tests;
#[cfg(test)]
mod tests;
mod volume;

use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::{AppHandle, State};

pub use flow::{create_with, delete_with, list_with, update_with};
pub use notes::save_project_notes;
pub use progress::{
    MarkDone, MarkResult, MarkTarget, MarkWallet, ProgressMatrix, ProgressRow, ProgressTask,
    mark_task_done, project_progress,
};
#[cfg(test)]
use tasks::page_with;
pub use tasks::{
    NewTask, PluginChoice, ProjectPage, TaskDirection, TaskEdit, TaskRow, add_project_task,
    delete_project_task, move_project_task, project_page, update_project_task,
};
pub use volume::{ProjectVolume, VolumeRow, project_volume};

use crate::commands::AppVault;
use crate::commands::ChainKey;
use crate::commands::VaultHandle;
use crate::commands::vault::emit_events;
use crate::vault::VaultError;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum ProjectStatus {
    New,
    Active,
    Claim,
    Ended,
}

impl ProjectStatus {
    const ALL: [Self; 4] = [Self::New, Self::Active, Self::Claim, Self::Ended];

    /// `projects.status` of the status.
    pub fn stored(self) -> &'static str {
        match self {
            Self::New => "new",
            Self::Active => "active",
            Self::Claim => "claim",
            Self::Ended => "ended",
        }
    }

    pub(crate) fn from_stored(text: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|s| s.stored() == text)
    }
}

/// What «New project» and «Edit project» send.
#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProjectInput {
    pub name: String,
    pub description: String,
    pub chains: Vec<ChainKey>,
    pub status: ProjectStatus,
}

/// Profiles that finished every task of the project, of every profile.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProjectProgress {
    pub done: u32,
    pub total: u32,
}

/// One project of the list.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProjectRow {
    pub id: String,
    pub name: String,
    pub description: String,
    /// In the order they were ticked.
    pub chains: Vec<ChainKey>,
    pub status: ProjectStatus,
    pub tasks: u32,
    /// Plugins the tasks are attached to, each once (J02).
    pub plugins: u32,
    pub profiles: ProjectProgress,
    /// ISO UTC: the latest of creation, the last edit and the last task mark.
    pub updated_at: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum ProjectError {
    Locked,
    /// The name is empty once the spaces around it are cut.
    NameEmpty,
    NotFound,
    /// Runs belong to the project; their history keeps it.
    HasRuns,
    /// A task label is empty once the spaces around it are cut (J02).
    LabelEmpty,
    /// The task already stands first (moving up) or last (moving down).
    Edge,
    /// A mark names a pool wallet: a mark belongs to a profile (J03).
    WalletWithoutProfile,
    Storage,
}

impl From<VaultError> for ProjectError {
    fn from(error: VaultError) -> Self {
        match error {
            VaultError::Locked => Self::Locked,
            _ => Self::Storage,
        }
    }
}

fn run<T>(
    app: &AppHandle,
    vault: &VaultHandle,
    flow: impl FnOnce(&mut AppVault) -> Result<T, ProjectError>,
) -> Result<T, ProjectError> {
    let (outer, events) = vault.call(|v| Ok(flow(v)));
    emit_events(app, events);
    outer.map_err(ProjectError::from).and_then(|inner| inner)
}

/// Every project with its networks, status, tasks and finished profiles, in the order they were made.
#[tauri::command]
#[specta::specta]
pub async fn list_projects(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
) -> Result<Vec<ProjectRow>, ProjectError> {
    run(&app, &vault, list_with)
}

/// «Create project»: returns the id of the new project.
#[tauri::command]
#[specta::specta]
pub async fn create_project(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    project: ProjectInput,
) -> Result<String, ProjectError> {
    run(&app, &vault, |v| create_with(v, &project))
}

/// «Save» of «Edit project»: every field and the networks at once.
#[tauri::command]
#[specta::specta]
pub async fn update_project(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    id: String,
    project: ProjectInput,
) -> Result<(), ProjectError> {
    run(&app, &vault, |v| update_with(v, &id, &project))
}

/// «Delete project»: its tasks, networks and marks go with it; profiles, wallets and transactions stay.
#[tauri::command]
#[specta::specta]
pub async fn delete_project(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    id: String,
) -> Result<(), ProjectError> {
    run(&app, &vault, |v| delete_with(v, &id))
}
