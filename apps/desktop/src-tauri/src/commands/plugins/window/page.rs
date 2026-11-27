//! The page of one plugin (PL05, ADR 0085). The head and the summary are the plugin's row of `list_plugins`; this
//! read gives the rest: the entry of its manifest, the projects that use it (by a task bound to it or by a run of it)
//! and its five newest runs. No secret, address or code of a run is in it.

use serde::{Deserialize, Serialize};
use specta::Type;

use super::super::PluginError;
use crate::commands::projects::ProjectStatus;
use crate::db::{Database, PluginRunSummary, PluginUse, Plugins, RunStatus};

/// A project that uses the plugin: the labels of its tasks bound to it (none when only a run names the plugin).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PluginProject {
    pub project_id: String,
    pub name: String,
    pub status: ProjectStatus,
    pub tasks: Vec<String>,
}

/// The status of a run as the window names it (`rn.status.*`; `interrupted` has no word of its own yet, Q98).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum PluginRunStatus {
    Running,
    Paused,
    Stopped,
    Limit,
    Done,
    DoneErrors,
    Failed,
    Interrupted,
}

impl From<RunStatus> for PluginRunStatus {
    fn from(status: RunStatus) -> Self {
        match status {
            RunStatus::Running => Self::Running,
            RunStatus::Paused => Self::Paused,
            RunStatus::Stopped => Self::Stopped,
            RunStatus::Limit => Self::Limit,
            RunStatus::Done => Self::Done,
            RunStatus::DoneErrors => Self::DoneErrors,
            RunStatus::Failed => Self::Failed,
            RunStatus::Interrupted => Self::Interrupted,
        }
    }
}

/// The signatures a run gave against its limit of actions.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub struct RunActions {
    pub done: u32,
    pub total: Option<u32>,
}

/// One run of the plugin, newest first; `project` is `null` for a run without one.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PluginRun {
    pub run_id: String,
    pub project: Option<String>,
    pub started_at: String,
    pub status: PluginRunStatus,
    pub actions: RunActions,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PluginPage {
    /// The entry of the manifest, as the check accepted it (`src/index.ts`).
    pub entry: String,
    pub used: Vec<PluginProject>,
    pub runs: Vec<PluginRun>,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct EntryView {
    entry: String,
}

fn project_of(used: PluginUse) -> Result<PluginProject, PluginError> {
    Ok(PluginProject {
        status: ProjectStatus::from_stored(&used.status).ok_or(PluginError::Storage)?,
        project_id: used.project_id,
        name: used.name,
        tasks: used.tasks,
    })
}

fn run_of(run: PluginRunSummary) -> PluginRun {
    PluginRun {
        run_id: run.id,
        project: run.project,
        started_at: run.started_at,
        status: run.status.into(),
        actions: RunActions {
            done: run.actions_done,
            total: run.max_actions,
        },
    }
}

pub fn page_with(database: &Database, id: &str) -> Result<PluginPage, PluginError> {
    let plugins = Plugins::new(database.clone());
    let detail = plugins.detail(id)?;
    let manifest = plugins.get(id)?.manifest;
    let view: EntryView = serde_json::from_str(&manifest).unwrap_or_default();
    Ok(PluginPage {
        entry: view.entry,
        used: detail
            .uses
            .into_iter()
            .map(project_of)
            .collect::<Result<_, _>>()?,
        runs: detail.runs.into_iter().map(run_of).collect(),
    })
}
