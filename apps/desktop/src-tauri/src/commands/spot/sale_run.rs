//! Running a sale (EX-11, E07): one run permits exactly the planned orders, they go one after another, a failed
//! order does not stop the others, «Stop» ends the run before the next order, and «Retry failed» sells the failed
//! orders of the last sale again under a new permit ([[0020]]).

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, PoisonError};

use super::assets::{Events, from_db, open};
use super::math::{plus, text, zero};
use super::node::SpotNode;
use super::order::{call_of, order_line, usd_fee};
use super::sale::{Planned, assets_of, plan, usd};
use super::{SaleOutcome, SaleReport, SaleRequest, SaleStatus, SpotError};
use crate::commands::VaultHandle;
use crate::db::{ActivityLog, Database};
use crate::runs::{OrderEnd, PermittedOrder, RunBook};
use crate::signer::exchange::{Decimal, ExchangeId, OrderAmount, OrderKind, OrderSpec, Side};

/// One sale at a time; «Stop»; the failed orders of the last sale for «Retry failed».
#[derive(Debug, Default)]
pub struct SaleGate {
    running: AtomicBool,
    stop: AtomicBool,
    failed: Mutex<Option<(ExchangeId, Vec<Planned>)>>,
}

impl SaleGate {
    pub fn stop(&self) {
        self.stop.store(true, Ordering::SeqCst);
    }
}

/// Holds the gate while a sale runs.
struct Running<'a>(&'a SaleGate);

impl<'a> Running<'a> {
    fn take(gate: &'a SaleGate) -> Result<Self, SpotError> {
        gate.running
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .map_err(|_| SpotError::Busy)?;
        gate.stop.store(false, Ordering::SeqCst);
        Ok(Self(gate))
    }
}

impl Drop for Running<'_> {
    fn drop(&mut self) {
        self.0.running.store(false, Ordering::SeqCst);
    }
}

/// The order of a planned sale as the core permits it: a market sell of the base quantity.
fn spec_of(order: &Planned) -> Result<OrderSpec, SpotError> {
    Ok(OrderSpec {
        symbol: order.symbol.clone(),
        side: Side::Sell,
        kind: OrderKind::Market,
        amount: OrderAmount::Base(
            Decimal::parse(&text(&order.quantity)).ok_or(SpotError::BelowMin)?,
        ),
        price: None,
    })
}

pub(super) type Progress<'a> = &'a mut dyn FnMut(&str, SaleStatus);

struct Sale<'a> {
    database: &'a Database,
    book: &'a RunBook,
    node: &'a dyn SpotNode,
    gate: &'a SaleGate,
    now: &'a dyn Fn() -> u64,
}

impl Sale<'_> {
    /// One run that permits exactly `orders`; their specs in the same order.
    fn permit(
        &self,
        exchange: ExchangeId,
        orders: &[Planned],
    ) -> Result<(String, Vec<OrderSpec>), SpotError> {
        let specs = orders.iter().map(spec_of).collect::<Result<Vec<_>, _>>()?;
        let permits = orders
            .iter()
            .zip(&specs)
            .map(|(order, spec)| PermittedOrder {
                account: order.account.clone(),
                exchange,
                order: spec.clone(),
                fee_usd: usd_fee(&order.fee),
            })
            .collect();
        let run = self
            .book
            .approve_orders(self.database, permits, (self.now)())
            .map_err(|_| SpotError::Storage)?;
        Ok((run, specs))
    }

    /// Places the orders of one asset; the failed ones go to `failed`.
    fn sell_asset(
        &self,
        (exchange, run): (ExchangeId, &str),
        own: &[(&Planned, &OrderSpec)],
        failed: &mut Vec<Planned>,
    ) -> SaleStatus {
        let mut status = SaleStatus::Sold;
        for (order, spec) in own {
            let call = call_of(exchange, &order.account, run, spec);
            let outcome = self.node.order(&call);
            let line = order_line(&order.symbol, spec, &outcome);
            let now = (self.now)();
            self.book
                .order_result(self.database, run, &line, outcome.is_ok(), now);
            if outcome.is_err() {
                status = SaleStatus::Failed;
                failed.push((*order).clone());
            }
        }
        status
    }

    /// Ends the run and writes the audit line.
    fn close(
        &self,
        exchange: ExchangeId,
        run: &str,
        counts: (usize, usize),
        stopped: bool,
    ) -> Result<(), SpotError> {
        let (orders, failed) = counts;
        let end = match (stopped, failed == 0) {
            (true, _) => OrderEnd::Stopped,
            (false, true) => OrderEnd::Done,
            (false, false) => OrderEnd::Failed,
        };
        self.book
            .finish_orders(self.database, run, end, (self.now)());
        let audit = format!(
            "exchange={}; orders={orders}; failed={failed}; stopped={stopped}",
            exchange.as_str()
        );
        ActivityLog::new(self.database.clone())
            .append("exchanges", "sale", &audit)
            .map(|_| ())
            .map_err(from_db)
    }

    /// Sells `orders` under one new run; returns the report and the failed orders.
    fn execute(
        &self,
        exchange: ExchangeId,
        orders: &[Planned],
        progress: Progress<'_>,
    ) -> Result<(SaleReport, Vec<Planned>), SpotError> {
        let (run, specs) = self.permit(exchange, orders)?;
        let assets = assets_of(orders);
        assets
            .iter()
            .for_each(|asset| progress(asset, SaleStatus::Queued));
        let (mut rows, mut failed, mut stopped) = (Vec::new(), Vec::new(), false);
        for asset in &assets {
            stopped = stopped || self.gate.stop.load(Ordering::SeqCst);
            let own: Vec<(&Planned, &OrderSpec)> = orders
                .iter()
                .zip(&specs)
                .filter(|(o, _)| &o.asset == asset)
                .collect();
            let proceeds = own.iter().fold(zero(), |s, (o, _)| plus(&s, &o.proceeds));
            let status = if stopped {
                SaleStatus::Queued
            } else {
                progress(asset, SaleStatus::Selling);
                let status = self.sell_asset((exchange, &run), &own, &mut failed);
                progress(asset, status);
                status
            };
            let asset = asset.clone();
            rows.push(SaleOutcome {
                asset,
                status,
                proceeds: usd(proceeds),
            });
        }
        self.close(exchange, &run, (orders.len(), failed.len()), stopped)?;
        let failed_orders = u32::try_from(failed.len()).unwrap_or(u32::MAX);
        let report = SaleReport {
            rows,
            failed_orders,
            stopped,
        };
        Ok((report, failed))
    }
}

fn remember(gate: &SaleGate, exchange: ExchangeId, failed: Vec<Planned>) {
    *gate.failed.lock().unwrap_or_else(PoisonError::into_inner) = Some((exchange, failed));
}

pub fn run_with(
    vault: &VaultHandle,
    book: &RunBook,
    node: &dyn SpotNode,
    gate: &SaleGate,
    (request, typed): (&SaleRequest, u32),
    now: &dyn Fn() -> u64,
    progress: Progress<'_>,
) -> (Result<SaleReport, SpotError>, Events) {
    let mut events = Vec::new();
    let result = Running::take(gate).and_then(|_running| {
        let database = open(vault, &mut events)?;
        let (exchange, orders, _) = plan(&database, node, request)?;
        if orders.is_empty() {
            return Err(SpotError::NothingToSell);
        }
        if usize::try_from(typed).ok() != Some(orders.len()) {
            return Err(SpotError::TypedMismatch);
        }
        let sale = Sale {
            database: &database,
            book,
            node,
            gate,
            now,
        };
        let (report, failed) = sale.execute(exchange, &orders, progress)?;
        remember(gate, exchange, failed);
        Ok(report)
    });
    (result, events)
}

/// «Retry failed»: the failed orders of the last sale, confirmed by their number, under a new permit.
pub fn retry_with(
    vault: &VaultHandle,
    book: &RunBook,
    node: &dyn SpotNode,
    gate: &SaleGate,
    typed: u32,
    now: &dyn Fn() -> u64,
    progress: Progress<'_>,
) -> (Result<SaleReport, SpotError>, Events) {
    let mut events = Vec::new();
    let result = Running::take(gate).and_then(|_running| {
        let last = gate
            .failed
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone();
        let (exchange, orders) = last
            .filter(|(_, o)| !o.is_empty())
            .ok_or(SpotError::NothingToSell)?;
        if usize::try_from(typed).ok() != Some(orders.len()) {
            return Err(SpotError::TypedMismatch);
        }
        let database = open(vault, &mut events)?;
        let sale = Sale {
            database: &database,
            book,
            node,
            gate,
            now,
        };
        let (report, failed) = sale.execute(exchange, &orders, progress)?;
        remember(gate, exchange, failed);
        Ok(report)
    });
    (result, events)
}
