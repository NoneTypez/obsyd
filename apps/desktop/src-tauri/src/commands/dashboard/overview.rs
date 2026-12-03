//! What the dashboard reads besides the portfolio series (B03, ADR 0105): the number of wallets, how many hold a
//! shown balance without a price, the most valuable wallets (public data only, as the wallet list) and the steps
//! of «Get started»; since B04 (ADR 0106) also the statistics tile and the To Do list. A read: no audit.

use serde::Serialize;
use specta::Type;

use super::{DashboardError, database, storage};
use crate::commands::AppVault;
use crate::commands::wallets::WalletRow;
use crate::db::{
    DashboardCounts, DashboardOverview as Overview, DashboardTiles, SetupSteps, TodoTask, iso_utc,
};

/// Which steps of «Get started» are done.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SetupProgress {
    pub profile: bool,
    pub keys: bool,
    /// An own data source was saved in the settings.
    pub sources: bool,
    /// A backup was written at least once.
    pub backup: bool,
}

impl From<SetupSteps> for SetupProgress {
    fn from(steps: SetupSteps) -> Self {
        Self {
            profile: steps.profile,
            keys: steps.keys,
            sources: steps.sources,
            backup: steps.backup,
        }
    }
}

/// The statistics tile: what the vault holds and the runs of projects that ended in the last seven days.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DashboardStats {
    pub profiles: u32,
    /// Network families with a wallet.
    pub networks: u32,
    /// Main and sub-accounts of every exchange.
    pub exchange_accounts: u32,
    pub runs_done: u32,
    /// Ended with errors, failed or interrupted.
    pub runs_with_errors: u32,
}

impl From<DashboardCounts> for DashboardStats {
    fn from(counts: DashboardCounts) -> Self {
        Self {
            profiles: counts.profiles,
            networks: counts.networks,
            exchange_accounts: counts.exchange_accounts,
            runs_done: counts.runs_done,
            runs_with_errors: counts.runs_with_errors,
        }
    }
}

/// A task of a project that goes on and how many profiles have not marked it (of every profile, Q91).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TodoRow {
    pub task_id: String,
    pub task: String,
    pub project_id: String,
    pub project: String,
    pub left: u32,
    pub total: u32,
}

impl From<TodoTask> for TodoRow {
    fn from(task: TodoTask) -> Self {
        Self {
            task_id: task.task_id,
            task: task.task,
            project_id: task.project_id,
            project: task.project,
            left: task.left,
            total: task.total,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DashboardOverview {
    pub wallets: u32,
    /// Wallets holding a shown balance the core has no price for; it is not in the totals.
    pub unpriced: u32,
    /// Up to 50 valued wallets by their exact value, largest first.
    pub top: Vec<WalletRow>,
    pub setup: SetupProgress,
    pub stats: DashboardStats,
    /// Up to 50 unfinished tasks, newest touched project first.
    pub todo: Vec<TodoRow>,
}

/// `now_ms` is the core's clock: the seven days of the statistics end there.
pub fn overview_with(
    vault: &mut AppVault,
    now_ms: u64,
) -> Result<DashboardOverview, DashboardError> {
    let database = database(vault)?;
    let summary = storage(Overview::new(database.clone()).read())?;
    let tiles = storage(DashboardTiles::new(database).read(&iso_utc(now_ms)))?;
    Ok(DashboardOverview {
        wallets: summary.wallets,
        unpriced: summary.unpriced,
        top: summary.top.into_iter().map(WalletRow::from).collect(),
        setup: summary.setup.into(),
        stats: tiles.stats.into(),
        todo: tiles.todo.into_iter().map(TodoRow::from).collect(),
    })
}
