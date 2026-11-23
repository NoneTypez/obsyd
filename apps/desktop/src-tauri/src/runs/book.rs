//! The runs of this process (RN01a, ADR 0051): each with its limits, tally, wallets, allow list and held keys
//! behind its own lock, so runs sign at the same time and are counted apart. The tally in memory is the one that
//! counts; the database gets every change, and a change made while it is closed (the vault is locked, Q26)
//! waits in order and is written when it opens.

use std::collections::{BTreeMap, HashMap};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use super::{Permit, RunError};
use crate::db::{
    ActivityLog, AllowKind, Allowed, Database, DbError, NewRun, RunEnd, RunStatus, RunStop, Runs,
    Wallets, iso_utc, new_id,
};
use crate::limits::{LimitHit, RunLimits, Tally};
use crate::signer::evm::{CHAIN_KEY, EvmAddress};
use crate::vault::{Clock, HeldEvmKeys, SecretId, SecretStore, Vault};

/// At most this many refusal events wait while the database is closed; later ones are dropped (the tally and
/// stops always wait).
const MAX_WAITING_EVENTS: usize = 1_000;

pub(super) struct ActiveRun {
    pub limits: RunLimits,
    pub tally: Tally,
    pub wallets: BTreeMap<String, SecretId>,
    pub allow: Vec<Allowed>,
    pub keys: HeldEvmKeys,
    /// A batch (B01): the only transfers the run signs, each once; `None` for a run of a permit.
    pub exact: Option<Vec<(super::transfers::PermittedTransfer, bool)>>,
}

/// A database change of a run.
pub(super) enum Change {
    Tally {
        run: String,
        spent: (String, u32),
        actions: u32,
    },
    Stop {
        run: String,
        stop: RunStop,
    },
    Event {
        run: String,
        ts: String,
        message: String,
    },
    /// What became of one order (E07) or one withdrawal (E06) of an exchange run.
    Order {
        run: String,
        ts: String,
        level: &'static str,
        step: &'static str,
        message: String,
    },
    Finish {
        run: String,
        end: RunEnd,
    },
}

#[derive(Default)]
pub struct RunBook {
    runs: Mutex<HashMap<String, Arc<Mutex<ActiveRun>>>>,
    /// Runs of exchange orders (E07): they hold no keys, the vault signs each order while it is unlocked.
    pub(super) orders: Mutex<HashMap<String, Arc<Mutex<super::orders::ActiveOrders>>>>,
    /// Runs that ended in this process: at a limit, or finished (`None`, W07).
    pub(super) stopped: Mutex<HashMap<String, Option<LimitHit>>>,
    waiting: Mutex<Vec<Change>>,
    /// The hash each wallet of a batch had signed, by run (B01): kept after the run ends.
    pub(super) signed: Mutex<HashMap<String, Vec<(String, String)>>>,
}

pub(super) fn guard<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

/// `evm:<chain id>` with a chain id from 1.
pub(super) fn chain_id_of(network: &str) -> Option<u64> {
    let digits = network.strip_prefix("evm:")?;
    let id: u64 = digits.parse().ok()?;
    (id > 0 && digits == id.to_string()).then_some(id)
}

fn canonical(allow: &[Allowed]) -> Result<Vec<Allowed>, RunError> {
    allow
        .iter()
        .map(|entry| {
            chain_id_of(&entry.chain_key).ok_or(RunError::BadAddress)?;
            let address = EvmAddress::parse(&entry.address).map_err(|_| RunError::BadAddress)?;
            Ok(Allowed {
                address: address.to_string(),
                ..entry.clone()
            })
        })
        .collect()
}

impl RunBook {
    /// Allows a run: checks every limit, takes the keys of its wallets from the unlocked vault (Q26 option A) and
    /// writes the run, its wallets and its allow list. Returns the id of the run.
    pub fn approve<S: SecretStore, C: Clock>(
        &self,
        vault: &mut Vault<S, C>,
        database: &Database,
        permit: &Permit,
        now_ms: u64,
    ) -> Result<String, RunError> {
        let limits = RunLimits::new(&permit.limits, now_ms)?;
        if permit.wallet_ids.is_empty() {
            return Err(RunError::NoWallets);
        }
        let allow = canonical(&permit.allow)?;
        let wallets = wallet_keys(database, &permit.wallet_ids)?;
        let ids: Vec<SecretId> = wallets.values().copied().collect();
        let keys = vault.hold_evm_keys(&ids)?;
        let id = new_id();
        Runs::new(database.clone()).create(&NewRun {
            id: id.clone(),
            project_id: permit.project_id.clone(),
            max_usd: (
                limits.max_usd().raw().0.to_owned(),
                limits.max_usd().raw().1,
            ),
            max_actions: limits.max_actions(),
            deadline: iso_utc(limits.deadline_ms()),
            approved_at: iso_utc(now_ms),
            wallet_ids: permit.wallet_ids.clone(),
            allow: allow.clone(),
        })?;
        let details = format!(
            "limit={}; actions={}; wallets={}; allowed={}",
            limits.max_usd().to_text(),
            limits.max_actions(),
            wallets.len(),
            allow.len()
        );
        ActivityLog::new(database.clone()).append("runs", "permit", &details)?;
        let run = ActiveRun {
            limits,
            tally: Tally::default(),
            wallets,
            allow,
            keys,
            exact: None,
        };
        guard(&self.runs).insert(id.clone(), Arc::new(Mutex::new(run)));
        Ok(id)
    }

    /// The run if it goes on; `Stopped` if it stopped in this process, `UnknownRun` otherwise.
    pub(super) fn active(&self, id: &str) -> Result<Arc<Mutex<ActiveRun>>, RunError> {
        if let Some(run) = guard(&self.runs).get(id) {
            return Ok(Arc::clone(run));
        }
        match guard(&self.stopped).get(id) {
            Some(Some(hit)) => Err(RunError::Stopped(*hit)),
            Some(None) => Err(RunError::Finished),
            None => Err(RunError::UnknownRun),
        }
    }

    pub fn is_active(&self, id: &str) -> bool {
        guard(&self.runs).contains_key(id) || guard(&self.orders).contains_key(id)
    }

    pub fn active_count(&self) -> usize {
        guard(&self.runs).len() + guard(&self.orders).len()
    }

    /// What a running run has used.
    pub fn tally(&self, id: &str) -> Option<Tally> {
        if let Some(run) = guard(&self.orders).get(id).cloned() {
            return Some(guard(&run).tally.clone());
        }
        let run = guard(&self.runs).get(id).cloned()?;
        let tally = guard(&run).tally.clone();
        Some(tally)
    }

    /// Ends the run at `hit`: its keys go, the stop and its reason are written (or wait for the database).
    pub(super) fn stop(
        &self,
        database: &Database,
        id: &str,
        run: &ActiveRun,
        hit: LimitHit,
        now_ms: u64,
    ) {
        guard(&self.runs).remove(id);
        guard(&self.stopped).insert(id.to_owned(), Some(hit));
        let stop = RunStop {
            status: RunStatus::Limit,
            reason: reason(hit).to_owned(),
            at: iso_utc(now_ms),
            message: limit_message(run, hit),
        };
        self.record(
            database,
            Change::Stop {
                run: id.to_owned(),
                stop,
            },
        );
    }

    /// Stops every run whose time is up, also when it asks for nothing. Returns how many stopped.
    pub fn expire_due(&self, database: &Database, now_ms: u64) -> usize {
        let runs: Vec<(String, Arc<Mutex<ActiveRun>>)> = guard(&self.runs)
            .iter()
            .map(|(id, run)| (id.clone(), Arc::clone(run)))
            .collect();
        let mut stopped = 0;
        for (id, run) in runs {
            let run = guard(&run);
            if run.limits.expired(now_ms) && self.is_active(&id) {
                self.stop(database, &id, &run, LimitHit::Deadline, now_ms);
                stopped += 1;
            }
        }
        stopped
    }

    pub(super) fn record_tally(&self, database: &Database, id: &str, tally: &Tally) {
        let (raw, decimals) = tally.spent().raw();
        let change = Change::Tally {
            run: id.to_owned(),
            spent: (raw.to_owned(), decimals),
            actions: tally.actions(),
        };
        self.record(database, change);
    }

    /// A refusal of the run, without the data of the request.
    pub(super) fn record_refusal(&self, database: &Database, id: &str, reason: &str, now_ms: u64) {
        let message = format!("refused; reason={reason}");
        let change = Change::Event {
            run: id.to_owned(),
            ts: iso_utc(now_ms),
            message,
        };
        self.record(database, change);
    }

    pub(super) fn record(&self, database: &Database, change: Change) {
        let mut waiting = guard(&self.waiting);
        if waiting.is_empty() && write(database, &change).is_ok() {
            return;
        }
        if let Change::Tally { run, .. } = &change {
            waiting.retain(|old| !matches!(old, Change::Tally { run: other, .. } if other == run));
        }
        let events = waiting
            .iter()
            .filter(|c| matches!(c, Change::Event { .. }))
            .count();
        if !matches!(change, Change::Event { .. }) || events < MAX_WAITING_EVENTS {
            waiting.push(change);
        }
        flush_waiting(database, &mut waiting);
    }

    /// Ends a run this process allowed: its keys go (if it still went) and it signs nothing more. Returns whether
    /// the run was known here.
    pub(super) fn retire(&self, id: &str) -> bool {
        let held =
            guard(&self.runs).remove(id).is_some() | guard(&self.orders).remove(id).is_some();
        let mut stopped = guard(&self.stopped);
        let known = held || stopped.contains_key(id);
        if known {
            stopped.insert(id.to_owned(), None);
        }
        known
    }

    /// Writes the changes that waited for the database, in order; stops at the first that still fails.
    pub fn flush(&self, database: &Database) {
        flush_waiting(database, &mut guard(&self.waiting));
    }

    /// After an unlock: writes what waited, then marks `interrupted` every run the database calls running that
    /// this process does not hold (the keys of a run live only as long as the process). Returns how many.
    pub fn recover(&self, database: &Database, now_ms: u64) -> usize {
        self.flush(database);
        let mut keep: Vec<String> = guard(&self.runs).keys().cloned().collect();
        keep.extend(guard(&self.orders).keys().cloned());
        Runs::new(database.clone())
            .interrupt_running(&iso_utc(now_ms), &keep)
            .unwrap_or(0)
    }

    #[cfg(test)]
    pub(super) fn forget_for_test(&self, id: &str) {
        guard(&self.runs).remove(id);
    }
}

fn flush_waiting(database: &Database, waiting: &mut Vec<Change>) {
    let written = waiting
        .iter()
        .take_while(|change| write(database, change).is_ok())
        .count();
    waiting.drain(..written);
}

fn write(database: &Database, change: &Change) -> Result<(), DbError> {
    let runs = Runs::new(database.clone());
    match change {
        Change::Tally {
            run,
            spent,
            actions,
        } => runs.record_tally(run, (&spent.0, spent.1), *actions),
        Change::Stop { run, stop } => runs.stop(run, stop),
        Change::Event { run, ts, message } => runs.event(run, ts, "warn", "sign", message),
        Change::Order {
            run,
            ts,
            level,
            step,
            message,
        } => runs.event(run, ts, level, step, message),
        Change::Finish { run, end } => runs.finish(run, end),
    }
}

fn wallet_keys(
    database: &Database,
    ids: &[String],
) -> Result<BTreeMap<String, SecretId>, RunError> {
    let wallets = Wallets::new(database.clone());
    let mut keys = BTreeMap::new();
    for id in ids {
        let wallet = wallets.get(id)?;
        if wallet.chain_key != CHAIN_KEY {
            return Err(RunError::UnsupportedWallet);
        }
        keys.insert(id.clone(), wallet.secret_id);
    }
    Ok(keys)
}

pub(super) fn reason(hit: LimitHit) -> &'static str {
    match hit {
        LimitHit::Spend => "spend",
        LimitHit::Actions => "actions",
        LimitHit::Deadline => "deadline",
    }
}

fn limit_message(run: &ActiveRun, hit: LimitHit) -> String {
    let head = format!("limitReached; limit={}", reason(hit));
    match hit {
        LimitHit::Spend => format!(
            "{head}; spent={}; max={}",
            run.tally.spent().to_text(),
            run.limits.max_usd().to_text()
        ),
        LimitHit::Actions => format!(
            "{head}; actions={}; max={}",
            run.tally.actions(),
            run.limits.max_actions()
        ),
        LimitHit::Deadline => format!("{head}; deadline={}", iso_utc(run.limits.deadline_ms())),
    }
}

/// Whether `address` is allowed as `kind` on `network` in the run.
pub(super) fn allows(
    run: &ActiveRun,
    kind: AllowKind,
    network: &str,
    address: &EvmAddress,
) -> bool {
    let text = address.to_string();
    run.allow
        .iter()
        .any(|entry| entry.kind == kind && entry.chain_key == network && entry.address == text)
}
