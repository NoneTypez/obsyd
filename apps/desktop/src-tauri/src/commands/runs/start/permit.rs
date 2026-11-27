//! The start of a run (RN03, ADR 0006, 0020, 0087): nothing is written until every check passed — a known project,
//! an enabled task plugin (criterion 2), all three limits within their bounds, at least one target and the typed
//! number equal to the targets (criterion 1). Then one permit: the plugin's current version pinned, the contracts of
//! its manifest as the allow list, the keys of exactly the planned wallets held (`RunBook::approve`).

use super::plan::planned;
use super::{StartRun, StartRunError};
use crate::db::{Database, RunPlugin};
use crate::limits::{LimitInput, RunLimits};
use crate::runs::{Permit, RunBook, RunError};
use crate::vault::{Clock, SecretStore, Vault};

fn refusal(error: RunError) -> StartRunError {
    match error {
        RunError::Locked => StartRunError::Locked,
        RunError::Limit(_) => StartRunError::Limits,
        RunError::NoWallets => StartRunError::NoTargets,
        _ => StartRunError::Storage,
    }
}

/// Allows the run and returns its id; the caller starts the runner of the plugin.
pub fn start_with<S: SecretStore, C: Clock>(
    vault: &mut Vault<S, C>,
    book: &RunBook,
    database: &Database,
    run: &StartRun,
    now_ms: u64,
) -> Result<String, StartRunError> {
    let planned = planned(database, &run.request)?;
    if !planned.plugin.enabled {
        return Err(StartRunError::PluginDisabled);
    }
    if !planned.task {
        return Err(StartRunError::NotATask);
    }
    let limits = LimitInput::from(&run.limits);
    RunLimits::new(&limits, now_ms).map_err(|_| StartRunError::Limits)?;
    if planned.wallet_ids.is_empty() {
        return Err(StartRunError::NoTargets);
    }
    if usize::try_from(run.typed).ok() != Some(planned.wallet_ids.len()) {
        return Err(StartRunError::WrongCount);
    }
    let permit = Permit {
        project_id: Some(run.request.project_id.clone()),
        limits,
        wallet_ids: planned.wallet_ids,
        allow: planned.contracts,
        plugin: Some(RunPlugin {
            plugin_id: planned.plugin.id,
            code_hash: planned.plugin.code_hash,
        }),
    };
    book.approve(vault, database, &permit, now_ms)
        .map_err(refusal)
}
