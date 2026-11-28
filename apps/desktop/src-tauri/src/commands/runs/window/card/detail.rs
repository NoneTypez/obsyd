//! The detail of a run of a project (RN04, ADR 0089): its names, status and why it stopped, the exact tally
//! against its three limits, the times and its targets with their steps, attempts and error word. No address but
//! a pool wallet's own as its name, no secret, hash or event text.

use std::path::Path;

use serde::Serialize;
use specta::Type;

use super::super::{RunActions, RunControlError, RunState};
use crate::commands::UsdAmount;
use crate::commands::plugins::version_steps;
use crate::db::{Database, DbError, ItemStatus, Plugins, RunRecord, RunTarget, Runs};

/// The status of one target as the window names it (`rn.item.*`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum ItemState {
    Queued,
    Running,
    Done,
    Failed,
    Stopped,
}

impl From<ItemStatus> for ItemState {
    fn from(status: ItemStatus) -> Self {
        match status {
            ItemStatus::Queued => Self::Queued,
            ItemStatus::Running => Self::Running,
            ItemStatus::Done => Self::Done,
            ItemStatus::Failed => Self::Failed,
            ItemStatus::Stopped => Self::Stopped,
        }
    }
}

/// Which limit stopped a run.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum LimitKind {
    Spend,
    Actions,
    Deadline,
}

/// One target: its name, status, the steps it finished, its attempts and its error word.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RunTargetRow {
    pub id: String,
    pub name: String,
    pub status: ItemState,
    pub steps_done: u32,
    pub attempts: u32,
    pub error: Option<String>,
}

/// A run of a project for its card; `steps` is how many steps each target has. Times are ISO UTC.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RunDetail {
    pub id: String,
    pub project: String,
    pub plugin: Option<String>,
    pub status: RunState,
    pub stop_reason: Option<LimitKind>,
    pub spent: UsdAmount,
    pub limit: UsdAmount,
    pub actions: RunActions,
    pub approved_at: String,
    pub deadline: String,
    pub finished_at: Option<String>,
    pub retry_of: Option<String>,
    pub steps: u32,
    pub targets: Vec<RunTargetRow>,
}

fn storage(error: DbError) -> RunControlError {
    match error {
        DbError::NotFound => RunControlError::UnknownRun,
        DbError::Closed => RunControlError::Locked,
        _ => RunControlError::Storage,
    }
}

fn limit_kind(reason: Option<&str>) -> Option<LimitKind> {
    match reason? {
        "spend" => Some(LimitKind::Spend),
        "actions" => Some(LimitKind::Actions),
        "deadline" => Some(LimitKind::Deadline),
        _ => None,
    }
}

/// The steps of the pinned version's manifest (at least one: a plugin without steps finishes one), or, when the
/// version is no longer on the disk, the most any target finished.
fn steps_of(database: &Database, root: &Path, record: &RunRecord, targets: &[RunTarget]) -> u32 {
    let most = targets.iter().map(|t| t.item.steps_done).max().unwrap_or(0);
    let manifest = record.plugin.as_ref().and_then(|pin| {
        let plugin = Plugins::new(database.clone()).get(&pin.plugin_id).ok()?;
        version_steps(root, &plugin.key, &pin.code_hash)
    });
    let declared = manifest.map_or(0, |steps| u32::try_from(steps.len()).unwrap_or(u32::MAX));
    declared.max(most).max(1)
}

fn row_of(target: RunTarget) -> RunTargetRow {
    RunTargetRow {
        id: target.item.id,
        name: target.name,
        status: target.item.status.into(),
        steps_done: target.item.steps_done,
        attempts: target.item.attempts,
        error: target.item.error,
    }
}

pub fn detail_with(
    database: &Database,
    root: &Path,
    run: &str,
) -> Result<RunDetail, RunControlError> {
    let runs = Runs::new(database.clone());
    let label = runs
        .label(run)
        .map_err(storage)?
        .ok_or(RunControlError::UnknownRun)?;
    let record = runs.get(run).map_err(storage)?;
    let targets = runs.targets(run).map_err(storage)?;
    let usd = |(raw, decimals): (String, u32)| UsdAmount { raw, decimals };
    Ok(RunDetail {
        id: run.to_owned(),
        project: label.project,
        plugin: label.plugin,
        status: record.status.into(),
        stop_reason: limit_kind(record.stop_reason.as_deref()),
        spent: usd(record.spent_usd.clone()),
        limit: usd(record.max_usd.clone()),
        actions: RunActions {
            done: record.actions_done,
            total: Some(record.max_actions),
        },
        approved_at: record.approved_at.clone(),
        deadline: record.deadline.clone(),
        finished_at: record.finished_at.clone(),
        retry_of: record.retry_of.clone(),
        steps: steps_of(database, root, &record, &targets),
        targets: targets.into_iter().map(row_of).collect(),
    })
}
