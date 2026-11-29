//! The runner of a trial (RN03b, ADR 0088): the plugin's current version runs for every target in `dry` mode, one
//! target after another, as a run would. The trial holds no key: the sidecar asks `estimate_request`, never a
//! signature. When a target finishes, the core reads its wallet's native balance on every network the estimates
//! named and compares it with the wei the transactions would need; a balance below is `LowBalance`.

use std::cmp::Ordering;
use std::path::Path;
use std::time::Duration;

use serde_json::json;

use super::install::remove_version;
use super::runner::{ANSWER_GRACE_MS, Ending, Version, ask_target, error_word, plugin_params};
use super::{Held, PluginError, PluginPins, SHORT_TIMEOUT, SidecarCall};
use crate::commands::VaultHandle;
use crate::commands::net::{SourceKind, resolve_sources};
use crate::db::decimal::compare_decimals;
use crate::db::{Database, Plugins, RunItem, Wallets};
use crate::runs::{TrialBook, TrialOutcome, Word};

/// How long one target of a trial may run before the sidecar aborts it.
pub const TRIAL_TARGET_MS: u64 = 120_000;

pub struct TrialRunner<'a> {
    pub vault: &'a VaultHandle,
    pub trials: &'a TrialBook,
    pub pins: &'a PluginPins,
    pub call: SidecarCall<'a>,
    /// The folder of installed plugins.
    pub root: &'a Path,
    /// The folder of the profiles' browsers (PL03): a trial names it, its browser never starts.
    pub browsers: &'a Path,
    pub clock: &'a (dyn Fn() -> u64 + Sync),
    /// Hears how many targets are through, of how many, after each one.
    pub progress: &'a (dyn Fn(usize, usize) + Sync),
}

/// The plugin a trial runs: its row and the version it is pinned to.
pub struct TrialPlugin {
    pub plugin_id: String,
    pub version: Held,
}

fn database(runner: &TrialRunner<'_>) -> Result<Database, PluginError> {
    let (database, _) = runner.vault.call(|vault| Ok(vault.store_mut().database()));
    database.map_err(|_| PluginError::Locked)
}

/// Runs the trial to its end, or until it is cancelled or replaced.
pub fn run_trial_with(
    runner: &TrialRunner<'_>,
    trial: &str,
    plugin: &TrialPlugin,
) -> Result<(), PluginError> {
    let database = database(runner)?;
    runner.pins.hold(trial, plugin.version.clone());
    while let Some(item) = runner.trials.start_next(trial) {
        let outcome = check_target(runner, &database, (trial, &item), &plugin.version);
        runner.trials.end_target(trial, &item.id, outcome);
        if let Some(view) = runner.trials.view(trial) {
            (runner.progress)(view.done(), view.targets.len());
        }
    }
    runner.pins.release(trial);
    runner.trials.cancel(trial);
    drop_if_replaced(runner, &database, plugin);
    Ok(())
}

/// A version updated during the trial goes from the disk once nothing holds it (as after a run, PL02).
fn drop_if_replaced(runner: &TrialRunner<'_>, database: &Database, plugin: &TrialPlugin) {
    let Held { key, hash, .. } = &plugin.version;
    let current = Plugins::new(database.clone())
        .get(&plugin.plugin_id)
        .map(|row| row.code_hash);
    let replaced = current.map_or(true, |current| &current != hash);
    if replaced && !runner.pins.in_use(key, hash) {
        remove_version(runner.call, runner.root, key, hash);
    }
}

fn check_target(
    runner: &TrialRunner<'_>,
    database: &Database,
    (trial, item): (&str, &RunItem),
    held: &Held,
) -> TrialOutcome {
    let failed = |word: &'static str| TrialOutcome::Failed(Word::of(word));
    let version = Version {
        key: &held.key,
        hash: &held.hash,
    };
    let deadline = (runner.clock)() + TRIAL_TARGET_MS;
    let Some(params) = plugin_params(
        (runner.vault, runner.root, runner.browsers),
        (trial, item),
        &version,
        ("dry", deadline),
    ) else {
        return failed("other");
    };
    let wait = Duration::from_millis(TRIAL_TARGET_MS + ANSWER_GRACE_MS);
    let halted = || !runner.trials.is_going(trial);
    match ask_target(runner.call, (trial, params), wait, &halted) {
        Ending::Done => balance_outcome(runner, database, (trial, item)),
        Ending::Failed(code) => TrialOutcome::Failed(error_word(code.as_deref())),
        Ending::Stopped => failed("stopped"),
        Ending::Crash => failed("crash"),
        // The plugin cannot run at all, or the sidecar went silent: the trial ends unfinished.
        Ending::Broken | Ending::Gone => {
            runner.trials.cancel(trial);
            failed("crash")
        }
    }
}

/// `Passed` when the wallet holds what every network needs, `LowBalance` when it does not, `rpc` when unread.
fn balance_outcome(
    runner: &TrialRunner<'_>,
    database: &Database,
    (trial, item): (&str, &RunItem),
) -> TrialOutcome {
    let needs = runner.trials.needs(trial, &item.id);
    if needs.is_empty() {
        return TrialOutcome::Passed;
    }
    let unread = TrialOutcome::Failed(Word::of("rpc"));
    let wallet = item
        .wallet_id
        .as_deref()
        .and_then(|id| Wallets::new(database.clone()).get(id).ok());
    let Some(wallet) = wallet else {
        return unread;
    };
    let sources = resolve_sources(Some(database));
    let mut low = false;
    for (network, need) in needs {
        let source = sources
            .iter()
            .find(|source| source.kind == SourceKind::Evm && source.network_key() == network);
        let Some(source) = source else {
            return unread;
        };
        let params = json!({ "rpcUrl": source.rpc_url, "address": wallet.address });
        let reply = (runner.call)("evm.balance", params, SHORT_TIMEOUT);
        let balance = reply.ok().and_then(|reply| {
            let digits = reply["amountRaw"].as_str()?;
            crate::db::decimal::is_digits(digits).then(|| digits.to_owned())
        });
        let Some(balance) = balance else {
            return unread;
        };
        low |= compare_decimals((&balance, 0), (&need, 0)) == Ordering::Less;
    }
    if low {
        TrialOutcome::LowBalance
    } else {
        TrialOutcome::Passed
    }
}
