//! The runs of this process (RN01a, ADR 0051): each with its limits, tally, wallets, allow list and held keys
//! behind its own lock, so runs sign at the same time and are counted apart. The tally in memory is the one that
//! counts; the database gets every change through the journal (`journal.rs`), also while it is closed.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use super::events::{Key, Level, Line, Var, Word};
use super::items::Settle;
use super::journal::Change;
use super::{Permit, RunError};
use crate::db::{
    ActivityLog, AllowKind, Allowed, Database, NewRun, RunItem, RunLabel, RunStatus, RunStop, Runs,
    Wallets, iso_utc, new_id,
};
use crate::limits::{LimitHit, RunLimits, Tally};
use crate::signer::evm::{CHAIN_KEY, EvmAddress};
use crate::vault::{Clock, HeldEvmKeys, SecretId, SecretStore, Vault};

pub(super) struct ActiveRun {
    pub limits: RunLimits,
    pub tally: Tally,
    pub wallets: BTreeMap<String, SecretId>,
    pub allow: Vec<Allowed>,
    pub keys: HeldEvmKeys,
    /// A batch (B01): the only transfers the run signs, each once; `None` for a run of a permit.
    pub exact: Option<Vec<(super::transfers::PermittedTransfer, bool)>>,
    /// The project and plugin of a run of a project, for the runs that go on while the database is closed (RN04).
    pub label: Option<RunLabel>,
}

#[derive(Default)]
pub struct RunBook {
    pub(super) runs: Mutex<HashMap<String, Arc<Mutex<ActiveRun>>>>,
    /// Runs of exchange orders (E07): they hold no keys, the vault signs each order while it is unlocked.
    pub(super) orders: Mutex<HashMap<String, Arc<Mutex<super::orders::ActiveOrders>>>>,
    /// Runs that ended in this process: at a limit, or finished (`None`, W07).
    pub(super) stopped: Mutex<HashMap<String, Option<LimitHit>>>,
    pub(super) waiting: Mutex<Vec<Change>>,
    /// The hash each wallet had signed, by run: kept after the run ends (B01 asks it before a retry).
    pub(super) signed: Mutex<HashMap<String, Vec<super::fees::SignedOp>>>,
    /// The tally of each run that ended in this process: a receipt settles it after the end (W07b).
    pub(super) ended: Mutex<HashMap<String, Tally>>,
    /// Single transfers whose sending went silent after the signature: running until a receipt tells (W07b).
    pub(super) awaiting: Mutex<HashSet<String>>,
    /// The items of the runs of this process (RN01b): kept after a run ends.
    pub(super) items: Mutex<HashMap<String, Vec<RunItem>>>,
    /// Runs the person paused (RN01b).
    pub(super) paused: Mutex<HashSet<String>>,
    /// Runs whose spend came close to the limit and said so once (`nearLimit`).
    pub(super) warned: Mutex<HashSet<String>>,
    /// Hears every change of a run's status (RN02).
    pub(super) listener: Mutex<Option<super::notify::Listener>>,
    /// Hears every new line of a run's log (RN04).
    pub(super) log_listener: Mutex<Option<super::notify::LogListener>>,
    /// Hears the end of every run of a project (RN05).
    pub(super) end_listener: Mutex<Option<super::notify::EndListener>>,
    /// The names of each run of a project of this process: kept after it ends, for the notification (RN05).
    pub(super) labels: Mutex<HashMap<String, RunLabel>>,
}

const HOUR_MS: u64 = 3_600_000;

pub(super) fn guard<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

/// `evm:<chain id>` with a chain id from 1.
pub(super) fn chain_id_of(network: &str) -> Option<u64> {
    let digits = network.strip_prefix("evm:")?;
    let id: u64 = digits.parse().ok()?;
    (id > 0 && digits == id.to_string()).then_some(id)
}

pub(super) fn canonical(allow: &[Allowed]) -> Result<Vec<Allowed>, RunError> {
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
        self.approve_linked(vault, database, (permit, None), now_ms)
    }

    /// `approve`, the new run naming the run it retries or goes on with (RN01b).
    pub(super) fn approve_linked<S: SecretStore, C: Clock>(
        &self,
        vault: &mut Vault<S, C>,
        database: &Database,
        (permit, retry_of): (&Permit, Option<&str>),
        now_ms: u64,
    ) -> Result<String, RunError> {
        let kind = if permit.project_id.is_some() {
            "project"
        } else {
            "transfer"
        };
        self.approve_as(vault, database, (permit, retry_of, kind), now_ms)
    }

    /// `approve_linked`, the audit naming the kind of the run (`project`, `transfer`, `batch`) for the journal (L01).
    pub(super) fn approve_as<S: SecretStore, C: Clock>(
        &self,
        vault: &mut Vault<S, C>,
        database: &Database,
        (permit, retry_of, kind): (&Permit, Option<&str>, &str),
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
            plugin: permit.plugin.clone(),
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
            retry_of: retry_of.map(str::to_owned),
        })?;
        let details = format!(
            "run={id}; kind={kind}; limit={}; actions={}; wallets={}; allowed={}",
            limits.max_usd().to_text(),
            limits.max_actions(),
            wallets.len(),
            allow.len()
        );
        ActivityLog::new(database.clone()).append("runs", "permit", &details)?;
        let label = Runs::new(database.clone()).label(&id).ok().flatten();
        if let Some(label) = &label {
            guard(&self.labels).insert(id.clone(), label.clone());
        }
        let run = ActiveRun {
            limits,
            tally: Tally::default(),
            wallets,
            allow,
            keys,
            exact: None,
            label,
        };
        self.load_items(database, &id)?;
        self.started(database, &id, &run.limits, now_ms);
        guard(&self.runs).insert(id.clone(), Arc::new(Mutex::new(run)));
        Ok(id)
    }

    /// The first line of a run: its limits (`rn.ev.start`); the window hears the start.
    pub(super) fn started(&self, database: &Database, id: &str, limits: &RunLimits, now_ms: u64) {
        let hours = limits
            .deadline_ms()
            .saturating_sub(now_ms)
            .div_ceil(HOUR_MS);
        let line = Line::new(Level::Info, &Word::of("run"), Key::Start)
            .with("limit", Var::usd(limits.max_usd()))
            .with("actions", Var::count(limits.max_actions().into()))
            .with("hours", Var::count(hours));
        self.log(database, id, &line, now_ms);
        self.changed(id, RunStatus::Running);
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
        guard(&self.ended).insert(id.to_owned(), run.tally.clone());
        guard(&self.runs).remove(id);
        guard(&self.stopped).insert(id.to_owned(), Some(hit));
        self.stopped_at_limit(database, id, limit_line(run, hit), (hit, now_ms));
    }

    /// Writes a stop at a limit: the targets settle, the run ends with the line that says which limit, then
    /// `limitStop`. The run is already out of the book.
    pub(super) fn stopped_at_limit(
        &self,
        database: &Database,
        id: &str,
        line: Line,
        (hit, now_ms): (LimitHit, u64),
    ) {
        guard(&self.paused).remove(id);
        self.settle_items(database, id, (Settle::Waiting, "limit"));
        let stop = RunStop {
            status: RunStatus::Limit,
            reason: reason(hit).to_owned(),
            at: iso_utc(now_ms),
            event: line.row(now_ms),
        };
        self.record(
            database,
            Change::Stop {
                run: id.to_owned(),
                stop,
            },
        );
        let after = Line::new(Level::Info, &Word::of("run"), Key::LimitStop);
        self.log(database, id, &after, now_ms);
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

    /// Ends a run this process allowed: its keys go (if it still went) and it signs nothing more. Returns whether
    /// the run was known here.
    pub(super) fn retire(&self, id: &str) -> bool {
        let removed = guard(&self.runs).remove(id);
        if let Some(run) = &removed {
            let tally = guard(run).tally.clone();
            guard(&self.ended).insert(id.to_owned(), tally);
        }
        let held = removed.is_some() | guard(&self.orders).remove(id).is_some();
        let mut stopped = guard(&self.stopped);
        let known = held || stopped.contains_key(id);
        if known {
            stopped.insert(id.to_owned(), None);
        }
        guard(&self.paused).remove(id);
        known
    }

    /// A refusal of the run with its reason word, without the data of the request.
    pub(super) fn record_refusal(
        &self,
        database: &Database,
        id: &str,
        reason: &'static str,
        now_ms: u64,
    ) {
        let line = Line::new(Level::Warn, &Word::of("sign"), Key::Refused)
            .with("reason", Var::word(&Word::of(reason)));
        self.log_refusal(database, id, &line, now_ms);
    }

    /// After an unlock: writes what waited, then marks `interrupted` every run the database calls running that
    /// this process does not hold (the keys of a run live only as long as the process). Returns how many.
    pub fn recover(&self, database: &Database, now_ms: u64) -> usize {
        self.flush(database);
        let mut keep: Vec<String> = guard(&self.runs).keys().cloned().collect();
        keep.extend(guard(&self.orders).keys().cloned());
        keep.extend(guard(&self.awaiting).iter().cloned());
        Runs::new(database.clone())
            .interrupt_running(&iso_utc(now_ms), &keep)
            .unwrap_or(0)
    }

    #[cfg(test)]
    pub(super) fn forget_for_test(&self, id: &str) {
        guard(&self.runs).remove(id);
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

/// `limitReached` with the limit and what was used of it.
pub(super) fn limit_line(run: &ActiveRun, hit: LimitHit) -> Line {
    let head = Line::new(Level::Error, &Word::of("limit"), Key::LimitReached)
        .with("limit", Var::word(&Word::of(reason(hit))));
    match hit {
        LimitHit::Spend => head
            .with("spent", Var::usd(run.tally.spent()))
            .with("max", Var::usd(run.limits.max_usd())),
        LimitHit::Actions => head
            .with("actions", Var::count(run.tally.actions().into()))
            .with("max", Var::count(run.limits.max_actions().into())),
        LimitHit::Deadline => head.with("deadline", Var::time(run.limits.deadline_ms())),
    }
}

/// Whether an allow list holds the address of this kind on this network.
pub(super) fn allowed_in(
    allow: &[Allowed],
    kind: AllowKind,
    network: &str,
    address: &EvmAddress,
) -> bool {
    let text = address.to_string();
    allow
        .iter()
        .any(|entry| entry.kind == kind && entry.chain_key == network && entry.address == text)
}
