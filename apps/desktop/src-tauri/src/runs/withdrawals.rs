//! Runs of withdrawals from an exchange to wallets (E06, ADR 0065). A person allows a list of withdrawals; the
//! run's limits follow from it: as many actions as withdrawals, an hour. The core signs a withdrawal of the run
//! only when it is exactly one of the permitted withdrawals not signed yet — the withdrawal the core read from
//! the request itself (`signer/exchange/withdraw.rs`).
//!
//! A permitted withdrawal can only be made from a wallet of the database (`PermittedWithdrawal::to_wallet`):
//! no caller can name an address, so the core never permits a payout to an address that is not a wallet of
//! OBSYD in the network of the withdrawal. The fee of the exchange is not known here (B01 reads it), so a
//! withdrawal counts as an action without a cost and the spend limit is the smallest one.

use std::sync::{Arc, Mutex};

use super::book::guard;
use super::events::{Key, Level, Line, Word};
use super::items::Settle;
use super::orders::failed;
use super::orders::{ActiveOrders, limits_of};
use super::top_ups::TopUp;
use super::{RunBook, RunError};
use crate::db::{
    ActivityLog, AllowKind, Allowed, Database, NewRun, RunStatus, Runs, Wallet, iso_utc, new_id,
};
use crate::limits::{LimitInput, RunLimits, Usd, check};
use crate::signer::deposit::family_of;
use crate::signer::exchange::{
    Decimal, ExchangeId, SignError, WithdrawSpec, knows_network, names_network,
};

/// What an exchange account pays out: the coin, the network (a key of the core, `evm:42161`), the amount and
/// the id of the request where the exchange takes one.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Payout {
    pub account: String,
    pub exchange: ExchangeId,
    pub coin: String,
    pub network: String,
    pub amount: Decimal,
    pub client_id: Option<String>,
}

/// One withdrawal a person allowed: a payout to a wallet of the database.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PermittedWithdrawal {
    pub(super) payout: Payout,
    wallet_id: String,
    address: String,
    /// The transfer from the trading account to the funding account the withdrawal may need first (E10).
    pub(super) top_up: Option<TopUp>,
    /// What it counts against the spend limit: nothing for one withdrawal (E06), the amount and the fee in USD in
    /// a batch (B01).
    cost: Usd,
}

impl PermittedWithdrawal {
    /// `payout` to `wallet`: none unless the wallet is of the network's family of addresses and the core knows
    /// the names exchanges give the network. This is the only way to make one.
    pub fn to_wallet(wallet: &Wallet, payout: Payout) -> Option<Self> {
        let same_family = family_of(&payout.network) == Some(wallet.chain_key.as_str());
        let cost = Usd::parse("0")?;
        (same_family && knows_network(&payout.network)).then(|| Self {
            payout,
            wallet_id: wallet.id.clone(),
            address: wallet.address.clone(),
            top_up: None,
            cost,
        })
    }

    /// The same withdrawal counting `cost` (USD) against the spend limit of its run.
    #[must_use]
    pub fn with_cost(self, cost: Usd) -> Self {
        Self { cost, ..self }
    }

    pub fn payout(&self) -> &Payout {
        &self.payout
    }

    /// Whether `spec` (read from a signed request of `account` on `exchange`) is this withdrawal exactly.
    fn is(&self, account: &str, exchange: ExchangeId, spec: &WithdrawSpec) -> bool {
        let p = &self.payout;
        p.account == account
            && p.exchange == exchange
            && p.coin == spec.coin
            && names_network(&p.network, &p.coin, &spec.chain)
            && self.address == spec.address
            && p.amount == spec.amount
            && p.client_id == spec.client_id
    }
}

/// How a run of withdrawals ended.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WithdrawEnd {
    /// The exchange took every request.
    Done,
    /// Some (or the only) request failed.
    Failed,
}

fn new_run(id: &str, run: &ActiveOrders, now_ms: u64) -> NewRun {
    let mut wallet_ids: Vec<String> = Vec::new();
    let mut allow: Vec<Allowed> = Vec::new();
    for (withdrawal, _) in &run.withdrawals {
        if !wallet_ids.contains(&withdrawal.wallet_id) {
            wallet_ids.push(withdrawal.wallet_id.clone());
        }
        let entry = Allowed {
            kind: AllowKind::Recipient,
            chain_key: withdrawal.payout.network.clone(),
            address: withdrawal.address.clone(),
        };
        if !allow.contains(&entry) {
            allow.push(entry);
        }
    }
    let (raw, decimals) = run.limits.max_usd().raw();
    NewRun {
        plugin: None,
        id: id.to_owned(),
        project_id: None,
        max_usd: (raw.to_owned(), decimals),
        max_actions: run.limits.max_actions(),
        deadline: iso_utc(run.limits.deadline_ms()),
        approved_at: iso_utc(now_ms),
        wallet_ids,
        allow,
        retry_of: None,
    }
}

impl RunBook {
    /// Allows a run of `withdrawals` and writes it with its recipients. Returns the id of the run.
    pub fn approve_withdrawals(
        &self,
        database: &Database,
        withdrawals: Vec<PermittedWithdrawal>,
        now_ms: u64,
    ) -> Result<String, RunError> {
        if withdrawals.is_empty() {
            return Err(RunError::NoOrders);
        }
        let limits = limits_of(withdrawals.len(), &[], now_ms)?;
        self.start_withdrawals(database, withdrawals, limits, now_ms)
    }

    /// Allows a batch of `withdrawals` under the batch's own `limits` (B01). Returns the id of the run.
    pub fn approve_withdrawals_limited(
        &self,
        database: &Database,
        withdrawals: Vec<PermittedWithdrawal>,
        limits: &LimitInput,
        now_ms: u64,
    ) -> Result<String, RunError> {
        let limits = RunLimits::new(limits, now_ms)?;
        self.start_withdrawals(database, withdrawals, limits, now_ms)
    }

    fn start_withdrawals(
        &self,
        database: &Database,
        withdrawals: Vec<PermittedWithdrawal>,
        limits: RunLimits,
        now_ms: u64,
    ) -> Result<String, RunError> {
        let Some(first) = withdrawals.first() else {
            return Err(RunError::NoOrders);
        };
        let exchange = first.payout.exchange;
        let count = withdrawals.len();
        let run = ActiveOrders::of_withdrawals(limits, withdrawals);
        let id = new_id();
        Runs::new(database.clone()).create(&new_run(&id, &run, now_ms))?;
        let details = format!(
            "run={id}; exchange={}; withdrawals={count}; limit={}",
            exchange.as_str(),
            run.limits.max_usd().to_text()
        );
        ActivityLog::new(database.clone()).append("exchanges", "withdraw_permit", &details)?;
        self.load_items(database, &id)?;
        self.started(database, &id, &run.limits, now_ms);
        guard(&self.orders).insert(id.clone(), Arc::new(Mutex::new(run)));
        Ok(id)
    }

    /// Lets `withdrawal` of `account` through when the run permits it and has not signed it yet; counts it.
    pub fn admit_withdrawal(
        &self,
        database: &Database,
        id: &str,
        account: &str,
        exchange: ExchangeId,
        withdrawal: &WithdrawSpec,
        now_ms: u64,
    ) -> Result<(), SignError> {
        let run = self.order_run(id)?;
        let mut run = guard(&run);
        if !run
            .withdrawals
            .iter()
            .any(|(permitted, _)| permitted.payout.account == account)
        {
            return Err(SignError::RunNotAllowed);
        }
        let Some(at) = run
            .withdrawals
            .iter()
            .position(|(permitted, signed)| !signed && permitted.is(account, exchange, withdrawal))
        else {
            self.record_refusal(database, id, "withdrawal", now_ms);
            return Err(SignError::WithdrawalMismatch);
        };
        let cost = run.withdrawals[at].0.cost.clone();
        if let Err(hit) = check(&run.limits, &run.tally, &cost, now_ms) {
            self.stop_orders(database, id, &run, hit, now_ms);
            return Err(SignError::RunStopped);
        }
        run.withdrawals[at].1 = true;
        run.tally.record(&cost);
        let tally = run.tally.clone();
        self.record_tally(database, id, &tally);
        let wallet = run.withdrawals[at].0.wallet_id.clone();
        let item = self.count_action(database, id, &wallet);
        self.exchange_signed(database, (id, item), (exchange, "withdraw"), now_ms);
        Ok(())
    }

    /// One line in the run's log about one withdrawal: the asset, the network and what came of it.
    pub fn withdrawal_result(&self, database: &Database, id: &str, line: &Line, now_ms: u64) {
        self.log(database, id, line, now_ms);
    }

    /// Ends a run of withdrawals of this process: it signs nothing more. An unknown run writes nothing.
    pub fn finish_withdrawals(&self, database: &Database, id: &str, end: WithdrawEnd, now_ms: u64) {
        if !self.retire(id) {
            return;
        }
        let step = Word::of("withdraw");
        let (status, line) = match end {
            WithdrawEnd::Done => (RunStatus::Done, Line::new(Level::Info, &step, Key::Done)),
            WithdrawEnd::Failed => (
                RunStatus::Failed,
                failed(&step, Level::Error, "withdrawals"),
            ),
        };
        self.settle_items(database, id, (Settle::All, "stopped"));
        self.end(database, id, (status, line), now_ms);
    }
}
