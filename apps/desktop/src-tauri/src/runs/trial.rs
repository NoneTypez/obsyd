//! The trial before a run (RN03b, ADR 0088): the plugin runs for every target in `dry` mode and the core estimates
//! each transaction it would have signed. A trial is not a run: it holds no key (nothing can sign with it), writes
//! no `runs` row, item or log line, and lives in memory only, one at a time. `sign_request` with its id finds no
//! run; `estimate_request` checks the transaction exactly as a signature would (`sign::assess`) and counts its
//! worst case per target: the spend (fee and the value of a call), the fee alone and the wei each network needs.

use std::collections::BTreeMap;
use std::sync::Mutex;

use super::book::{canonical, guard};
use super::events::Word;
use super::sign::assess;
use super::{Pricing, RunError, SignRequest};
use crate::db::decimal::DecimalSum;
use crate::db::{Allowed, ItemStatus, RunItem, new_id};
use crate::limits::Usd;

/// A wallet the trial runs for (`target_of` of PL02 finds its profile) and its public address, as the plan shows it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TrialWallet {
    pub wallet_id: String,
    pub address: String,
}

/// How a target of the trial came out.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum TrialOutcome {
    Waiting,
    Checking,
    /// The plugin finished and the wallet holds what its transactions would need.
    Passed,
    /// The plugin finished, but the wallet's balance is below the estimate on some network.
    LowBalance,
    /// The plugin failed (its refusal word) or the balance could not be read (`rpc`).
    Failed(Word),
}

/// One target and what the core counted for it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TrialTarget {
    pub item: RunItem,
    pub address: String,
    pub spend: Usd,
    pub gas: Usd,
    /// The wei each network needs for the target's transactions (worst-case fee plus value), as digits.
    pub need: BTreeMap<String, String>,
    pub outcome: TrialOutcome,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TrialView {
    pub id: String,
    pub going: bool,
    pub targets: Vec<TrialTarget>,
}

impl TrialView {
    /// The targets the trial is through with.
    pub fn done(&self) -> usize {
        let through = |target: &&TrialTarget| {
            !matches!(
                target.outcome,
                TrialOutcome::Waiting | TrialOutcome::Checking
            )
        };
        self.targets.iter().filter(through).count()
    }
}

struct Trial {
    view: TrialView,
    allow: Vec<Allowed>,
}

#[derive(Default)]
pub struct TrialBook(Mutex<Option<Trial>>);

fn item_of(wallet: &TrialWallet) -> RunItem {
    RunItem {
        id: new_id(),
        profile_id: None,
        wallet_id: Some(wallet.wallet_id.clone()),
        status: ItemStatus::Queued,
        attempts: 0,
        steps_done: 0,
        actions: 0,
        error: None,
    }
}

fn add_wei(need: &mut BTreeMap<String, String>, network: &str, parts: [&str; 2]) -> Option<()> {
    let mut sum = DecimalSum::default();
    sum.add(need.get(network).map_or("0", String::as_str), 0)?;
    for part in parts {
        sum.add(part, 0)?;
    }
    need.insert(network.to_owned(), sum.raw()?.0);
    Some(())
}

impl TrialBook {
    /// Opens a trial for the wallets, the allow list taken as a run would take it; a going trial is dropped.
    pub fn open(&self, allow: &[Allowed], wallets: &[TrialWallet]) -> Result<String, RunError> {
        if wallets.is_empty() {
            return Err(RunError::NoWallets);
        }
        let allow = canonical(allow)?;
        let targets = wallets
            .iter()
            .map(|wallet| TrialTarget {
                item: item_of(wallet),
                address: wallet.address.clone(),
                spend: Usd::zero(),
                gas: Usd::zero(),
                need: BTreeMap::new(),
                outcome: TrialOutcome::Waiting,
            })
            .collect();
        let id = new_id();
        let view = TrialView {
            id: id.clone(),
            going: true,
            targets,
        };
        *guard(&self.0) = Some(Trial { view, allow });
        Ok(id)
    }

    fn with<T>(&self, id: &str, read: impl FnOnce(&mut Trial) -> T) -> Option<T> {
        let mut current = guard(&self.0);
        current
            .as_mut()
            .filter(|trial| trial.view.id == id)
            .map(read)
    }

    pub fn is_going(&self, id: &str) -> bool {
        self.with(id, |trial| trial.view.going).unwrap_or(false)
    }

    /// Stops the trial: no target starts after this and nothing more is estimated.
    pub fn cancel(&self, id: &str) {
        self.with(id, |trial| trial.view.going = false);
    }

    pub fn view(&self, id: &str) -> Option<TrialView> {
        self.with(id, |trial| trial.view.clone())
    }

    /// Starts the first waiting target of a going trial.
    pub fn start_next(&self, id: &str) -> Option<RunItem> {
        self.with(id, |trial| {
            if !trial.view.going {
                return None;
            }
            let target = trial
                .view
                .targets
                .iter_mut()
                .find(|target| target.outcome == TrialOutcome::Waiting)?;
            target.outcome = TrialOutcome::Checking;
            target.item.status = ItemStatus::Running;
            Some(target.item.clone())
        })
        .flatten()
    }

    /// The target in flight of a going trial (`ctx` of PL07 serves it as it serves a run's).
    pub fn item_in_flight(&self, id: &str, item: &str) -> Result<RunItem, RunError> {
        self.with(id, |trial| {
            if !trial.view.going {
                return Err(RunError::Finished);
            }
            let target = trial
                .view
                .targets
                .iter()
                .find(|target| target.item.id == item)
                .ok_or(RunError::UnknownItem)?;
            if target.outcome != TrialOutcome::Checking {
                return Err(RunError::ItemState);
            }
            Ok(target.item.clone())
        })
        .unwrap_or(Err(RunError::UnknownRun))
    }

    /// Estimates one transaction of the target in flight; returns what a run would count for it.
    pub fn estimate(&self, pricing: &dyn Pricing, request: &SignRequest) -> Result<Usd, RunError> {
        self.with(&request.run_id, |trial| {
            if !trial.view.going {
                return Err(RunError::Finished);
            }
            let wallet = Some(request.wallet_id.as_str());
            let target = trial
                .view
                .targets
                .iter_mut()
                .find(|target| {
                    target.outcome == TrialOutcome::Checking
                        && target.item.wallet_id.as_deref() == wallet
                })
                .ok_or(RunError::WalletNotInRun)?;
            let assessed = assess(&trial.allow, pricing, request)?;
            let (fee_wei, value) = (assessed.tx.max_fee_wei(), assessed.tx.value.to_decimal());
            let mut need = target.need.clone();
            add_wei(&mut need, &request.network, [&fee_wei, &value]).ok_or(RunError::Malformed)?;
            target.need = need;
            target.spend = target.spend.plus(&assessed.cost);
            target.gas = target.gas.plus(&assessed.fee);
            Ok(assessed.cost)
        })
        .unwrap_or(Err(RunError::UnknownRun))
    }

    /// Ends the target in flight with its outcome.
    pub fn end_target(&self, id: &str, item: &str, outcome: TrialOutcome) {
        self.with(id, |trial| {
            let found = trial
                .view
                .targets
                .iter_mut()
                .find(|target| target.item.id == item);
            if let Some(target) = found {
                target.item.status = match outcome {
                    TrialOutcome::Failed(_) => ItemStatus::Failed,
                    _ => ItemStatus::Done,
                };
                target.outcome = outcome;
            }
        });
    }

    /// The wei the target needs, network by network.
    pub fn needs(&self, id: &str, item: &str) -> Vec<(String, String)> {
        self.with(id, |trial| {
            trial
                .view
                .targets
                .iter()
                .find(|target| target.item.id == item)
                .map(|target| target.need.clone().into_iter().collect())
                .unwrap_or_default()
        })
        .unwrap_or_default()
    }
}
