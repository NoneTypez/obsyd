//! The runs list (RN02, ADR 0086): every run of a project, newest first. The window splits the runs that go on
//! (running, paused) from the history. No address, secret, hash or event text is in a row.

use serde::Serialize;
use specta::Type;

use super::{RunActions, RunState};
use crate::commands::UsdAmount;
use crate::db::{Database, DbError, RunSummary, Runs};

/// One run: `plugin` is `null` when the plugin was deleted; money is exact (`limit` `null` without a spend limit);
/// times are ISO UTC, `startedAt` the creation of a run that has not started.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RunRow {
    pub id: String,
    pub project: String,
    pub plugin: Option<String>,
    pub status: RunState,
    pub actions: RunActions,
    pub spent: UsdAmount,
    pub limit: Option<UsdAmount>,
    pub started_at: String,
    pub finished_at: Option<String>,
    pub deadline: Option<String>,
    pub targets: RunTargetCounts,
}

/// How many targets the run has, how many failed and how many did not start.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub struct RunTargetCounts {
    pub total: u32,
    pub failed: u32,
    pub stopped: u32,
}

fn usd((raw, decimals): (String, u32)) -> UsdAmount {
    UsdAmount { raw, decimals }
}

fn row_of(run: RunSummary) -> RunRow {
    RunRow {
        id: run.id,
        project: run.project,
        plugin: run.plugin,
        status: run.status.into(),
        actions: RunActions {
            done: run.actions_done,
            total: run.max_actions,
        },
        spent: usd(run.spent.unwrap_or_else(|| ("0".to_owned(), 0))),
        limit: run.max_usd.map(usd),
        started_at: run.started_at,
        finished_at: run.finished_at,
        deadline: run.deadline,
        targets: RunTargetCounts {
            total: run.targets.total,
            failed: run.targets.failed,
            stopped: run.targets.stopped,
        },
    }
}

pub fn list_with(database: &Database) -> Result<Vec<RunRow>, DbError> {
    Ok(Runs::new(database.clone())
        .overview()?
        .into_iter()
        .map(row_of)
        .collect())
}
