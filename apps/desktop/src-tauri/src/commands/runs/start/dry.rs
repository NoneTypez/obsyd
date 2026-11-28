//! The trial of a new run (RN03b, ADR 0088) as the window sees it: opened for the same plan a start would allow — a
//! known project, an enabled task plugin pinned to its current version, at least one target — but without limits,
//! a typed number or a key; and its report: each target's exact estimate and outcome by its public address, the
//! totals, how far it is. No wallet id, key or secret is in the report.

use serde::Serialize;
use specta::Type;

use super::plan::planned;
use super::{RunRequest, StartRunError};
use crate::commands::UsdAmount;
use crate::commands::plugins::{Held, TrialPlugin};
use crate::db::{Database, Wallets};
use crate::limits::Usd;
use crate::runs::{TrialBook, TrialOutcome, TrialTarget, TrialWallet};

/// How a target of the trial came out.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum DryOutcome {
    Waiting,
    Checking,
    Passed,
    /// The wallet's balance is below what its transactions would need (`rn.v.dry.problem`).
    LowBalance,
    Failed,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DryTarget {
    pub address: String,
    /// Fee and the value of calls, the worst case; none until the target is through.
    pub spend: Option<UsdAmount>,
    pub gas: Option<UsdAmount>,
    pub outcome: DryOutcome,
    /// The word of a failure (`rpc`, `proxy`, `network`, …).
    pub reason: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DryRunReport {
    pub done: u32,
    pub total: u32,
    /// The trial still checks targets.
    pub going: bool,
    /// Every target is through; a trial that stopped short (a broken plugin, a silent sidecar) is not.
    pub finished: bool,
    /// The sums over the targets the plugin finished (a failed target counts nothing).
    pub spend: UsdAmount,
    pub gas: UsdAmount,
    pub targets: Vec<DryTarget>,
}

/// `DryRunProgress`: how many targets of the trial are through.
#[derive(Debug, Clone, Serialize, Type, tauri_specta::Event)]
#[serde(rename_all = "camelCase")]
pub struct DryRunProgress {
    pub trial_id: String,
    pub done: u32,
    pub total: u32,
}

/// Opens the trial of the request's plan; returns its id and the plugin version it runs.
pub fn open_trial_with(
    trials: &TrialBook,
    database: &Database,
    request: &RunRequest,
) -> Result<(String, TrialPlugin), StartRunError> {
    let planned = planned(database, request)?;
    if !planned.plugin.enabled {
        return Err(StartRunError::PluginDisabled);
    }
    if !planned.task {
        return Err(StartRunError::NotATask);
    }
    if planned.wallet_ids.is_empty() {
        return Err(StartRunError::NoTargets);
    }
    let wallets = Wallets::new(database.clone());
    let targets = planned
        .wallet_ids
        .iter()
        .map(|id| {
            let wallet = wallets.get(id)?;
            Ok(TrialWallet {
                wallet_id: wallet.id,
                address: wallet.address,
            })
        })
        .collect::<Result<Vec<_>, crate::db::DbError>>()?;
    let trial = trials
        .open(&planned.contracts, &targets)
        .map_err(|_| StartRunError::Storage)?;
    let version = Held {
        key: planned.plugin.key.clone(),
        hash: planned.plugin.code_hash.clone(),
        steps: planned.plan.steps,
    };
    let plugin = TrialPlugin {
        plugin_id: planned.plugin.id,
        version,
    };
    Ok((trial, plugin))
}

fn amount(usd: &Usd) -> UsdAmount {
    let (raw, decimals) = usd.raw();
    UsdAmount {
        raw: raw.to_owned(),
        decimals,
    }
}

fn target_of(target: &TrialTarget) -> DryTarget {
    let (outcome, reason) = match &target.outcome {
        TrialOutcome::Waiting => (DryOutcome::Waiting, None),
        TrialOutcome::Checking => (DryOutcome::Checking, None),
        TrialOutcome::Passed => (DryOutcome::Passed, None),
        TrialOutcome::LowBalance => (DryOutcome::LowBalance, None),
        TrialOutcome::Failed(word) => (DryOutcome::Failed, Some(word.as_str().to_owned())),
    };
    let through = matches!(outcome, DryOutcome::Passed | DryOutcome::LowBalance);
    DryTarget {
        address: target.address.clone(),
        spend: through.then(|| amount(&target.spend)),
        gas: through.then(|| amount(&target.gas)),
        outcome,
        reason,
    }
}

/// The report of the trial of this process; none for another or a replaced one.
pub fn dry_report(trials: &TrialBook, trial: &str) -> Option<DryRunReport> {
    let view = trials.view(trial)?;
    let (mut spend, mut gas) = (Usd::zero(), Usd::zero());
    let through = |target: &&TrialTarget| {
        matches!(
            target.outcome,
            TrialOutcome::Passed | TrialOutcome::LowBalance
        )
    };
    for target in view.targets.iter().filter(through) {
        spend = spend.plus(&target.spend);
        gas = gas.plus(&target.gas);
    }
    let count = |n: usize| u32::try_from(n).unwrap_or(u32::MAX);
    let (done, total) = (view.done(), view.targets.len());
    Some(DryRunReport {
        done: count(done),
        total: count(total),
        going: view.going,
        finished: done == total,
        spend: amount(&spend),
        gas: amount(&gas),
        targets: view.targets.iter().map(target_of).collect(),
    })
}
