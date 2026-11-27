//! The plan of a run's targets (RN03): every profile of the scope by name, or the pool's wallets in the order they
//! were made. A profile without an EVM wallet, or whose proxy failed its last check, is skipped with its reason
//! (plugins sign on EVM networks only); the first `count` of the others are the targets.

use serde_json::Value;

use super::{
    PlannedTarget, RunPlan, RunRequest, SkippedTarget, StartRunError, TargetSkip, TargetsOn,
};
use crate::commands::plugins::RUN_STEP;
use crate::db::{
    AllowKind, Allowed, Candidate, Database, DbError, InstalledPlugin, Plugins, Projects,
    RunCandidates,
};
use crate::signer::evm::CHAIN_KEY;

/// What the start needs beyond the window's plan: the plugin, the facts of its manifest and the signing wallets.
pub(super) struct Planned {
    pub plan: RunPlan,
    pub plugin: InstalledPlugin,
    pub task: bool,
    pub contracts: Vec<Allowed>,
    pub wallet_ids: Vec<String>,
}

fn words(value: &Value) -> Vec<String> {
    value
        .as_array()
        .map(|items| {
            items
                .iter()
                .filter_map(Value::as_str)
                .map(str::to_owned)
                .collect()
        })
        .unwrap_or_default()
}

/// The contracts of the manifest as the run's allow list, network by network.
fn contracts(manifest: &Value) -> Vec<Allowed> {
    let Some(networks) = manifest["contracts"].as_object() else {
        return Vec::new();
    };
    networks
        .iter()
        .flat_map(|(network, addresses)| {
            words(addresses).into_iter().map(|address| Allowed {
                kind: AllowKind::Contract,
                chain_key: network.clone(),
                address,
            })
        })
        .collect()
}

fn candidates(database: &Database, request: &RunRequest) -> Result<Vec<Candidate>, DbError> {
    let candidates = RunCandidates::new(database.clone());
    match request.on {
        TargetsOn::Profiles => candidates.profiles(request.group_id.as_deref(), CHAIN_KEY),
        TargetsOn::Wallets => candidates.pool(CHAIN_KEY),
    }
}

fn plugin_of(database: &Database, id: &str) -> Result<InstalledPlugin, StartRunError> {
    Plugins::new(database.clone())
        .get(id)
        .map_err(|error| match error {
            DbError::NotFound => StartRunError::UnknownPlugin,
            _ => StartRunError::Storage,
        })
}

pub(super) fn planned(database: &Database, request: &RunRequest) -> Result<Planned, StartRunError> {
    if !Projects::new(database.clone()).exists(&request.project_id)? {
        return Err(StartRunError::UnknownProject);
    }
    let plugin = plugin_of(database, &request.plugin_id)?;
    let manifest: Value =
        serde_json::from_str(&plugin.manifest).map_err(|_| StartRunError::Storage)?;
    let mut steps = words(&manifest["steps"]);
    if steps.is_empty() {
        steps.push(RUN_STEP.to_owned());
    }
    let (mut targets, mut skipped, mut wallet_ids) = (Vec::new(), Vec::new(), Vec::new());
    let wanted = usize::try_from(request.count).unwrap_or(usize::MAX);
    for candidate in candidates(database, request)? {
        let reason = match &candidate.wallet {
            None => Some(TargetSkip::NoWallet),
            Some(_) if candidate.proxy_failed => Some(TargetSkip::ProxyFail),
            Some(_) => None,
        };
        match (reason, candidate.wallet) {
            (Some(reason), _) => skipped.push(SkippedTarget {
                name: candidate.name,
                reason,
            }),
            (None, Some((id, address))) if targets.len() < wanted => {
                wallet_ids.push(id);
                targets.push(PlannedTarget {
                    name: candidate.name,
                    address,
                });
            }
            _ => {}
        }
    }
    Ok(Planned {
        task: manifest["kind"].as_str() == Some("task"),
        contracts: contracts(&manifest),
        plan: RunPlan {
            targets,
            skipped,
            steps,
        },
        plugin,
        wallet_ids,
    })
}

/// The targets, the skipped ones and the steps, as the window shows them on «Targets» and «Preview».
pub fn plan_with(database: &Database, request: &RunRequest) -> Result<RunPlan, StartRunError> {
    planned(database, request).map(|planned| planned.plan)
}
