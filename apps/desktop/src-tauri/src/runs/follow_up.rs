//! Follow-up runs (RN01b, ADR 0020, 0078). «Retry failed» is a new run of only the targets that failed; «resume»
//! of a run cut short (interrupted, stopped, at a limit) is a new run of the targets that did not start. Each is
//! a new permit: the same limits, project and allow list, a new deadline from now, the keys taken again from the
//! unlocked vault, and a link to the run it follows. A target given a signature in flight was failed when its run
//! ended, so «resume» never repeats it; only the person's «Retry failed» does.
//!
//! Only a run of a project has a follow-up here. A single transfer is sent again from its dialog; a batch (B01)
//! and the exchange runs build their own follow-up from exact operations — a permit of their allow list would let
//! one wallet pay another's address.

use super::{Permit, RunBook, RunError};
use crate::db::{Database, DbError, ItemStatus, Plugins, RunPlugin, RunStatus, Runs, ms_from_iso};
use crate::limits::{LimitInput, MAX_HOURS, Usd};
use crate::vault::{Clock, SecretStore, Vault};

const HOUR_MS: u64 = 3_600_000;

/// Which targets a follow-up takes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Which {
    Failed,
    NotStarted,
}

impl RunBook {
    /// A new run of only the targets of `run` that failed. Returns its id.
    pub fn retry_failed<S: SecretStore, C: Clock>(
        &self,
        vault: &mut Vault<S, C>,
        database: &Database,
        run: &str,
        now_ms: u64,
    ) -> Result<String, RunError> {
        self.follow_up(vault, database, (run, Which::Failed), now_ms)
    }

    /// A new run of the targets of `run` that did not start. Returns its id.
    pub fn resume_rest<S: SecretStore, C: Clock>(
        &self,
        vault: &mut Vault<S, C>,
        database: &Database,
        run: &str,
        now_ms: u64,
    ) -> Result<String, RunError> {
        self.follow_up(vault, database, (run, Which::NotStarted), now_ms)
    }

    fn follow_up<S: SecretStore, C: Clock>(
        &self,
        vault: &mut Vault<S, C>,
        database: &Database,
        (run, which): (&str, Which),
        now_ms: u64,
    ) -> Result<String, RunError> {
        self.flush(database);
        let runs = Runs::new(database.clone());
        let record = runs.get(run).map_err(|error| match error {
            DbError::NotFound => RunError::UnknownRun,
            other => RunError::from(other),
        })?;
        if self.is_active(run) || matches!(record.status, RunStatus::Running | RunStatus::Paused) {
            return Err(RunError::StillGoing);
        }
        let project = record.project_id.clone().ok_or(RunError::NoFollowUp)?;
        let wanted = |status: ItemStatus| match which {
            Which::Failed => status == ItemStatus::Failed,
            Which::NotStarted => matches!(status, ItemStatus::Queued | ItemStatus::Stopped),
        };
        let wallet_ids: Vec<String> = runs
            .items(run)?
            .into_iter()
            .filter(|item| wanted(item.status))
            .filter_map(|item| item.wallet_id)
            .collect();
        let permit = Permit {
            plugin: current_version(database, record.plugin.as_ref())?,
            project_id: Some(project),
            limits: same_limits(&record)?,
            wallet_ids,
            allow: runs.allow_list(run)?,
        };
        self.approve_linked(vault, database, (&permit, Some(run)), now_ms)
    }
}

/// A follow-up of a plugin's run runs the plugin's current version (PL02): the old one may be gone by then.
fn current_version(
    database: &Database,
    pin: Option<&RunPlugin>,
) -> Result<Option<RunPlugin>, RunError> {
    let Some(pin) = pin else {
        return Ok(None);
    };
    let plugin = Plugins::new(database.clone())
        .get(&pin.plugin_id)
        .map_err(|_| RunError::NoFollowUp)?;
    Ok(Some(RunPlugin {
        plugin_id: plugin.id,
        code_hash: plugin.code_hash,
    }))
}

/// The limits of the run again: the same spend and actions, as many hours as it was given.
fn same_limits(record: &crate::db::RunRecord) -> Result<LimitInput, RunError> {
    let (raw, decimals) = &record.max_usd;
    let max_usd = Usd::from_raw(raw, *decimals).ok_or(RunError::Storage)?;
    let given = ms_from_iso(&record.deadline)
        .zip(ms_from_iso(&record.approved_at))
        .map(|(deadline, approved)| deadline.saturating_sub(approved))
        .ok_or(RunError::Storage)?;
    let hours = u32::try_from(given.div_ceil(HOUR_MS))
        .unwrap_or(MAX_HOURS)
        .clamp(1, MAX_HOURS);
    Ok(LimitInput {
        max_usd: Some(max_usd.to_text()),
        max_actions: Some(record.max_actions),
        hours: Some(hours),
    })
}
