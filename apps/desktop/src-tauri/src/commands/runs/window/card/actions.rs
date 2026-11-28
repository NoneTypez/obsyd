//! What the run card does (RN04, ADR 0089, ADR 0020). «Stop» ends a run that goes on (a confirmation, no
//! password: it spends nothing). «Retry failed» of a run that goes on puts its failed targets back into its queue
//! under the same permit — only for a run a runner of this process carries out. After the end, «Retry failed» and
//! «Run the rest» are new runs under a new permit, confirmed by the typed number of their targets.

use serde::{Deserialize, Serialize};
use specta::Type;

use super::super::{RunActions, RunControlError, RunState};
use crate::commands::UsdAmount;
use crate::commands::runs::StartRunError;
use crate::db::{Database, DbError, ItemStatus, Plugins, Runs, iso_utc};
use crate::limits::Usd;
use crate::runs::{RunBook, RunError};
use crate::vault::{Clock, SecretStore, Vault};

pub fn stop_with(
    book: &RunBook,
    database: &Database,
    run: &str,
    now_ms: u64,
) -> Result<(), RunControlError> {
    if book.cancel(database, run, now_ms) {
        return Ok(());
    }
    Err(if book.has_ended(run) {
        RunControlError::Ended
    } else {
        RunControlError::UnknownRun
    })
}

/// Requeues the failed targets of `run` when a runner of this process (`held`) carries it out; how many.
pub fn retry_with(
    book: &RunBook,
    database: &Database,
    (run, held): (&str, bool),
    now_ms: u64,
) -> Result<u32, RunControlError> {
    if !held {
        return Err(RunControlError::UnknownRun);
    }
    book.requeue_failed(database, run, now_ms)
        .map_err(|error| match error {
            RunError::Locked => RunControlError::Locked,
            RunError::Finished | RunError::Stopped(_) => RunControlError::Ended,
            _ => RunControlError::UnknownRun,
        })
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum FollowUpWhich {
    /// The targets that failed.
    Failed,
    /// The targets that did not start.
    Rest,
}

/// A follow-up of an ended run and the number of its targets as typed.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FollowUp {
    pub run_id: String,
    pub which: FollowUpWhich,
    pub typed: u32,
}

fn refusal(error: RunError) -> StartRunError {
    match error {
        RunError::Locked => StartRunError::Locked,
        RunError::StillGoing => StartRunError::StillGoing,
        RunError::UnknownRun | RunError::NoFollowUp => StartRunError::UnknownRun,
        RunError::NoWallets => StartRunError::NoTargets,
        RunError::Limit(_) => StartRunError::Limits,
        _ => StartRunError::Storage,
    }
}

/// Checks the follow-up before anything is written: the run goes on no more, its plugin is enabled, the typed
/// number is the number of its targets of that kind. Returns the new run's id.
pub fn follow_up_with<S: SecretStore, C: Clock>(
    vault: &mut Vault<S, C>,
    book: &RunBook,
    database: &Database,
    ask: &FollowUp,
    now_ms: u64,
) -> Result<String, StartRunError> {
    let run = ask.run_id.as_str();
    let runs = Runs::new(database.clone());
    let record = runs.get(run).map_err(|error| match error {
        DbError::NotFound => StartRunError::UnknownRun,
        _ => StartRunError::Storage,
    })?;
    if book.is_active(run) {
        return Err(StartRunError::StillGoing);
    }
    if let Some(pin) = &record.plugin {
        let plugin = Plugins::new(database.clone()).get(&pin.plugin_id)?;
        if !plugin.enabled {
            return Err(StartRunError::PluginDisabled);
        }
    }
    let wanted = |status: ItemStatus| match ask.which {
        FollowUpWhich::Failed => status == ItemStatus::Failed,
        FollowUpWhich::Rest => matches!(status, ItemStatus::Queued | ItemStatus::Stopped),
    };
    let count = runs
        .items(run)?
        .into_iter()
        .filter(|item| wanted(item.status))
        .count();
    if count == 0 {
        return Err(StartRunError::NoTargets);
    }
    if usize::try_from(ask.typed).ok() != Some(count) {
        return Err(StartRunError::WrongCount);
    }
    let started = match ask.which {
        FollowUpWhich::Failed => book.retry_failed(vault, database, run, now_ms),
        FollowUpWhich::Rest => book.resume_rest(vault, database, run, now_ms),
    };
    started.map_err(refusal)
}

/// How many targets of a run that goes on are through, and how many it has.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub struct TargetsThrough {
    pub done: u32,
    pub total: u32,
}

/// A run of a project that goes on, as the rail and the auto-lock screen read it while the database is closed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct GoingRunRow {
    pub id: String,
    pub project: String,
    pub plugin: Option<String>,
    pub status: RunState,
    pub actions: RunActions,
    pub spent: UsdAmount,
    pub limit: UsdAmount,
    pub deadline: String,
    pub targets: TargetsThrough,
}

fn usd(value: &Usd) -> UsdAmount {
    let (raw, decimals) = value.raw();
    UsdAmount {
        raw: raw.to_owned(),
        decimals,
    }
}

pub fn going_with(book: &RunBook) -> Vec<GoingRunRow> {
    let mut rows: Vec<GoingRunRow> = book
        .going_runs()
        .into_iter()
        .map(|run| GoingRunRow {
            status: if run.paused {
                RunState::Paused
            } else {
                RunState::Running
            },
            actions: RunActions {
                done: run.actions,
                total: Some(run.max_actions),
            },
            spent: usd(&run.spent),
            limit: usd(&run.max_usd),
            deadline: iso_utc(run.deadline_ms),
            targets: TargetsThrough {
                done: run.targets.0,
                total: run.targets.1,
            },
            id: run.id,
            project: run.project,
            plugin: run.plugin,
        })
        .collect();
    rows.sort_by(|a, b| a.deadline.cmp(&b.deadline).then_with(|| a.id.cmp(&b.id)));
    rows
}
