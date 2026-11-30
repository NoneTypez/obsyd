//! Runs of exchange orders (E07, ADR 0064). A person allows a list of orders (one for «Place order», one per
//! asset and account for a sale); the run's limits follow from it: as many actions as orders, an hour, a spend
//! limit of the sum of their estimated fees. The core signs an order of the run only when it is exactly one of
//! the permitted orders not signed yet — the order the core read from the request itself (`signer/exchange/
//! order.rs`). Exchange keys are not held: an order is signed while the vault is unlocked, or not at all.

use std::sync::{Arc, Mutex};

use super::book::{guard, reason};
use super::events::{Key, Level, Line, Var, Word};
use super::items::Settle;
use super::withdrawals::PermittedWithdrawal;
use super::{RunBook, RunError};
use crate::db::{ActivityLog, Database, NewRun, RunStatus, Runs, iso_utc, new_id};
use crate::limits::{LimitHit, LimitInput, RunLimits, Tally, Usd, check};
use crate::signer::exchange::{
    ExchangeId, OrderSpec, RunGate, SignError, TransferSpec, WithdrawSpec,
};

/// The smallest spend limit: a run whose orders have no estimated fee (an unpriced asset) still needs one.
const LEAST_FEE_LIMIT: &str = "0.01";
/// The time an order run may take.
const ORDER_HOURS: u32 = 1;

/// One order a person allowed: the account that places it and what it trades.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PermittedOrder {
    pub account: String,
    pub exchange: ExchangeId,
    pub order: OrderSpec,
    /// The estimated fee in USD, counted against the spend limit when the order is signed.
    pub fee_usd: Usd,
}

/// A run of exchange writes: orders (E07) or withdrawals (E06), never both.
pub(super) struct ActiveOrders {
    pub(super) limits: RunLimits,
    pub(super) tally: Tally,
    /// The permitted orders and whether each was signed.
    orders: Vec<(PermittedOrder, bool)>,
    /// The permitted withdrawals and whether each was signed.
    pub(super) withdrawals: Vec<(PermittedWithdrawal, bool)>,
}

impl ActiveOrders {
    pub(super) fn of_withdrawals(limits: RunLimits, withdrawals: Vec<PermittedWithdrawal>) -> Self {
        Self {
            limits,
            tally: Tally::default(),
            orders: Vec::new(),
            withdrawals: withdrawals.into_iter().map(|w| (w, false)).collect(),
        }
    }
}

/// How an order run ended.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OrderEnd {
    /// Every order went through.
    Done,
    /// Some (or the only) order failed.
    Failed,
    /// The person stopped it.
    Stopped,
}

/// The limits of a run of `count` writes with these estimated fees: as many actions, an hour, the fees as the
/// spend limit (a cent at least).
pub(super) fn limits_of(
    count: usize,
    fee_estimates: &[&Usd],
    now_ms: u64,
) -> Result<RunLimits, RunError> {
    let mut fees = Usd::parse("0").ok_or(RunError::Malformed)?;
    for fee in fee_estimates {
        fees = fees.plus(fee);
    }
    let least = Usd::parse(LEAST_FEE_LIMIT).ok_or(RunError::Malformed)?;
    let max = if least.exceeds(&fees) { least } else { fees };
    let input = LimitInput {
        max_usd: Some(max.to_text()),
        max_actions: Some(u32::try_from(count).map_err(|_| RunError::Malformed)?),
        hours: Some(ORDER_HOURS),
    };
    Ok(RunLimits::new(&input, now_ms)?)
}

impl RunBook {
    /// Allows a run of `orders` and writes it (no project, no wallets). Returns the id of the run.
    pub fn approve_orders(
        &self,
        database: &Database,
        orders: Vec<PermittedOrder>,
        now_ms: u64,
    ) -> Result<String, RunError> {
        if orders.is_empty() {
            return Err(RunError::NoOrders);
        }
        let fees: Vec<&Usd> = orders.iter().map(|order| &order.fee_usd).collect();
        let limits = limits_of(orders.len(), &fees, now_ms)?;
        let id = new_id();
        let (raw, decimals) = limits.max_usd().raw();
        Runs::new(database.clone()).create(&NewRun {
            plugin: None,
            id: id.clone(),
            project_id: None,
            max_usd: (raw.to_owned(), decimals),
            max_actions: limits.max_actions(),
            deadline: iso_utc(limits.deadline_ms()),
            approved_at: iso_utc(now_ms),
            wallet_ids: Vec::new(),
            allow: Vec::new(),
            retry_of: None,
        })?;
        let details = format!(
            "run={id}; exchange={}; orders={}; limit={}",
            orders[0].exchange.as_str(),
            orders.len(),
            limits.max_usd().to_text()
        );
        ActivityLog::new(database.clone()).append("exchanges", "order_permit", &details)?;
        let run = ActiveOrders {
            limits,
            tally: Tally::default(),
            orders: orders.into_iter().map(|order| (order, false)).collect(),
            withdrawals: Vec::new(),
        };
        self.started(database, &id, &run.limits, now_ms);
        guard(&self.orders).insert(id.clone(), Arc::new(Mutex::new(run)));
        Ok(id)
    }

    pub(super) fn order_run(&self, id: &str) -> Result<Arc<Mutex<ActiveOrders>>, SignError> {
        if let Some(run) = guard(&self.orders).get(id) {
            return Ok(Arc::clone(run));
        }
        match guard(&self.stopped).get(id) {
            Some(_) => Err(SignError::RunStopped),
            None => Err(SignError::RunNotAllowed),
        }
    }

    /// Lets `order` of `account` through when the run permits it and has not signed it yet; counts it.
    pub fn admit_order(
        &self,
        database: &Database,
        id: &str,
        account: &str,
        exchange: ExchangeId,
        order: &OrderSpec,
        now_ms: u64,
    ) -> Result<(), SignError> {
        let run = self.order_run(id)?;
        let mut run = guard(&run);
        if !run
            .orders
            .iter()
            .any(|(permitted, _)| permitted.account == account)
        {
            return Err(SignError::RunNotAllowed);
        }
        let Some(at) = run.orders.iter().position(|(permitted, signed)| {
            !signed
                && permitted.account == account
                && permitted.exchange == exchange
                && permitted.order == *order
        }) else {
            self.record_refusal(database, id, "order", now_ms);
            return Err(SignError::OrderMismatch);
        };
        let fee = run.orders[at].0.fee_usd.clone();
        if let Err(hit) = check(&run.limits, &run.tally, &fee, now_ms) {
            self.stop_orders(database, id, &run, hit, now_ms);
            return Err(SignError::RunStopped);
        }
        run.orders[at].1 = true;
        run.tally.record(&fee);
        let tally = run.tally.clone();
        self.record_tally(database, id, &tally);
        self.exchange_signed(database, (id, None), (exchange, "order"), now_ms);
        Ok(())
    }

    pub(super) fn stop_orders(
        &self,
        database: &Database,
        id: &str,
        run: &ActiveOrders,
        hit: LimitHit,
        now_ms: u64,
    ) {
        guard(&self.orders).remove(id);
        guard(&self.stopped).insert(id.to_owned(), Some(hit));
        let line = Line::new(Level::Error, &Word::of("limit"), Key::LimitReached)
            .with("limit", Var::word(&Word::of(reason(hit))))
            .with("actions", Var::count(run.tally.actions().into()));
        self.stopped_at_limit(database, id, line, (hit, now_ms));
    }

    /// The line of an exchange write the core let through (an action): the exchange and what it was.
    pub(super) fn exchange_signed(
        &self,
        database: &Database,
        (id, item): (&str, Option<String>),
        (exchange, step): (ExchangeId, &'static str),
        now_ms: u64,
    ) {
        let mut line = Line::new(Level::Info, &Word::of(step), Key::Signed)
            .with("exchange", Var::word(&Word::of(exchange.as_str())));
        if let Some(item) = item {
            line = line.about(&item);
        }
        self.log(database, id, &line, now_ms);
    }

    /// One line in the run's log about one order: names, statuses and counts only (`Line` takes nothing else).
    pub fn order_result(&self, database: &Database, id: &str, line: &Line, now_ms: u64) {
        self.log(database, id, line, now_ms);
    }

    /// Ends an order run of this process: it signs nothing more. An unknown run writes nothing.
    pub fn finish_orders(&self, database: &Database, id: &str, end: OrderEnd, now_ms: u64) {
        if !self.retire(id) {
            return;
        }
        let step = Word::of("order");
        let (status, line) = match end {
            OrderEnd::Done => (RunStatus::Done, Line::new(Level::Info, &step, Key::Done)),
            OrderEnd::Failed => (RunStatus::Failed, failed(&step, Level::Error, "orders")),
            OrderEnd::Stopped => (RunStatus::Failed, failed(&step, Level::Warn, "stopped")),
        };
        self.settle_items(database, id, (Settle::All, "stopped"));
        self.end(database, id, (status, line), now_ms);
    }
}

/// `failed; reason=…`, the closing line of an exchange run that did not go through.
pub(super) fn failed(step: &Word, level: Level, reason: &'static str) -> Line {
    Line::new(level, step, Key::Failed).with("reason", Var::word(&Word::of(reason)))
}

/// The gate of the signer over the book of this process and its database (E07).
pub struct BookGate<'a> {
    pub book: &'a RunBook,
    pub database: &'a Database,
}

impl RunGate for BookGate<'_> {
    fn admit_transfer(
        &self,
        run: &str,
        account: &str,
        exchange: ExchangeId,
        transfer: &TransferSpec,
        now_ms: u64,
    ) -> Result<(), SignError> {
        self.book
            .admit_transfer(self.database, run, account, exchange, transfer, now_ms)
    }

    fn admit_withdrawal(
        &self,
        run: &str,
        account: &str,
        exchange: ExchangeId,
        withdrawal: &WithdrawSpec,
        now_ms: u64,
    ) -> Result<(), SignError> {
        self.book
            .admit_withdrawal(self.database, run, account, exchange, withdrawal, now_ms)
    }

    fn admit(
        &self,
        run: &str,
        account: &str,
        exchange: ExchangeId,
        order: &OrderSpec,
        now_ms: u64,
    ) -> Result<(), SignError> {
        self.book
            .admit_order(self.database, run, account, exchange, order, now_ms)
    }
}
