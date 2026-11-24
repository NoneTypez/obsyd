//! Runs of exchange orders (E07, ADR 0064). A person allows a list of orders (one for «Place order», one per
//! asset and account for a sale); the run's limits follow from it: as many actions as orders, an hour, a spend
//! limit of the sum of their estimated fees. The core signs an order of the run only when it is exactly one of
//! the permitted orders not signed yet — the order the core read from the request itself (`signer/exchange/
//! order.rs`). Exchange keys are not held: an order is signed while the vault is unlocked, or not at all.

use std::sync::{Arc, Mutex};

use super::book::{Change, guard, reason};
use super::withdrawals::PermittedWithdrawal;
use super::{RunBook, RunError};
use crate::db::{ActivityLog, Database, NewRun, RunEnd, RunStatus, RunStop, Runs, iso_utc, new_id};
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
            id: id.clone(),
            project_id: None,
            max_usd: (raw.to_owned(), decimals),
            max_actions: limits.max_actions(),
            deadline: iso_utc(limits.deadline_ms()),
            approved_at: iso_utc(now_ms),
            wallet_ids: Vec::new(),
            allow: Vec::new(),
        })?;
        let details = format!(
            "exchange={}; orders={}; limit={}",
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
        let stop = RunStop {
            status: RunStatus::Limit,
            reason: reason(hit).to_owned(),
            at: iso_utc(now_ms),
            message: format!(
                "limitReached; limit={}; actions={}",
                reason(hit),
                run.tally.actions()
            ),
        };
        self.record(
            database,
            Change::Stop {
                run: id.to_owned(),
                stop,
            },
        );
    }

    /// One line in the run's log about one order: names, statuses and counts only.
    pub fn order_result(
        &self,
        database: &Database,
        id: &str,
        message: &str,
        ok: bool,
        now_ms: u64,
    ) {
        let change = Change::Order {
            run: id.to_owned(),
            ts: iso_utc(now_ms),
            level: if ok { "info" } else { "error" },
            step: "order",
            message: message.to_owned(),
        };
        self.record(database, change);
    }

    /// Ends an order run of this process: it signs nothing more. An unknown run writes nothing.
    pub fn finish_orders(&self, database: &Database, id: &str, end: OrderEnd, now_ms: u64) {
        if !self.retire(id) {
            return;
        }
        let (status, level, message) = match end {
            OrderEnd::Done => (RunStatus::Done, "info", "done".to_owned()),
            OrderEnd::Failed => (
                RunStatus::Failed,
                "error",
                "failed; reason=orders".to_owned(),
            ),
            OrderEnd::Stopped => (
                RunStatus::Failed,
                "warn",
                "failed; reason=stopped".to_owned(),
            ),
        };
        let end = RunEnd {
            status,
            at: iso_utc(now_ms),
            step: "order",
            level,
            message,
        };
        self.record(
            database,
            Change::Finish {
                run: id.to_owned(),
                end,
            },
        );
    }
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
