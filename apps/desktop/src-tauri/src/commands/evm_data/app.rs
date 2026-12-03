//! The refresh commands (N02, ADR 0038; D01, ADR 0039): run off the async workers, one at a time, with the sidecar
//! as the node and the sources of this moment; a balance refresh also values the portfolio. The connection monitor
//! is woken afterwards (it reads the new data time). A balance refresh tells the monitor what it could read and
//! the window when it runs (D02, ADR 0048).

use std::time::Duration;

use tauri::{AppHandle, Manager};

use serde::Serialize;
use specta::Type;
use tauri_specta::Event;

use super::auto::AutoRefresh;
use super::{
    DataError, DataNode, RefreshGate, RefreshReport, open_database, refresh_all_with,
    refresh_exchange_values_with, refresh_history_with, refresh_portfolio_with,
};
use crate::commands::net::{
    NetMonitor, NetStatusChanged, Source, iso_utc, resolve_sources, wake_net_monitor,
};
use crate::commands::tokens;
use crate::commands::vault::emit_events;
use crate::commands::{
    EXCHANGE_CALL_TIMEOUT, ExchangeReport, NODE_CALL_TIMEOUT, SidecarExchanges, SidecarNode,
    SidecarSlot, VaultHandle, Venue, WithAdapters, with_adapter_side,
};
use crate::sidecar::SidecarError;
use crate::vault::{Clock, SystemClock};

/// One page of history may wait out a rate limit (up to 10 s) between two requests of up to 30 s each.
const HISTORY_CALL_TIMEOUT: Duration = Duration::from_secs(80);
/// The questions that go to an explorer paced at one request per 350 ms: a history page, ten Bitcoin addresses of
/// a balance question (N03), every Solana question (N04: several paced batches each), every TON question (N05:
/// paced at 1.1 s a request) and the Cosmos balances and history (N06: one paced request a wallet; a busy account's
/// page takes the public node seconds) and the Sui balances and history (N07: paced GraphQL requests). The token
/// questions of N09 wait their turn at the request gate like the rest: a discovery round of 25 Solana wallets is 51
/// requests, about a minute at the gate's budget.
const SLOW_METHODS: [&str; 17] = [
    "evm.history",
    "btc.history",
    "btc.balances",
    "sol.history",
    "sol.balances",
    "sol.tokenAccounts",
    "ton.balances",
    "ton.history",
    "cosmos.balances",
    "cosmos.history",
    "sui.balances",
    "sui.history",
    "evm.tokenBalances",
    "evm.tokenMeta",
    "sol.mintMeta",
    "ton.jettonMeta",
    "sui.coinMeta",
];

#[derive(Debug, Clone, PartialEq, Eq)]
enum Kind {
    Balances,
    History,
    /// The balances of the exchanges only (E04): every exchange, or one.
    Exchanges(Option<Venue>),
}

/// A balance refresh began or ended, manual or automatic (D02, ADR 0048): the window keeps «Refresh balances»
/// busy meanwhile and reads the list again at the end.
#[derive(Debug, Clone, Serialize, Type, Event)]
pub struct BalancesRefresh {
    pub running: bool,
}

fn run(
    app: &AppHandle,
    kind: Kind,
    wallet_ids: Option<&[String]>,
) -> Result<RefreshReport, DataError> {
    let gate = app.state::<RefreshGate>();
    let _pass = gate.enter().ok_or(DataError::Busy)?;
    let vault = app.state::<VaultHandle>();
    let (database, events) = open_database(&vault);
    emit_events(app, events);
    let sources = resolve_sources(Some(&database?));
    let balances = kind != Kind::History;
    if balances {
        let _ = BalancesRefresh { running: true }.emit(app);
    }
    let report = read(app, kind, &sources, wallet_ids);
    if balances {
        let _ = BalancesRefresh { running: false }.emit(app);
    }
    wake_net_monitor(app);
    report
}

/// The sidecar as a node, with the time each method may take.
fn ask(
    supervisor: &Option<std::sync::Arc<crate::sidecar::Supervisor>>,
    method: &str,
    params: serde_json::Value,
    timeout: Duration,
) -> Result<serde_json::Value, SidecarError> {
    match supervisor {
        Some(supervisor) => supervisor.call(method, params, timeout),
        None => Err(SidecarError::NotRunning),
    }
}

/// Tells the monitor what a balance refresh could read: networks and prices, then exchanges.
fn record(
    app: &AppHandle,
    sources: &[Source],
    report: &RefreshReport,
    exchanges: Option<(&ExchangeReport, bool)>,
    now: &str,
) {
    let monitor = app.state::<NetMonitor>();
    let mut status = None;
    if exchanges.is_none_or(|(_, whole)| whole) {
        status = monitor.record_refresh(sources, report, now).or(status);
    }
    if let Some((read, whole)) = exchanges {
        status = monitor.record_exchanges(read, whole, now).or(status);
    }
    if let Some(status) = status {
        let _ = NetStatusChanged { status }.emit(app);
    }
}

fn read(
    app: &AppHandle,
    kind: Kind,
    sources: &[Source],
    wallet_ids: Option<&[String]>,
) -> Result<RefreshReport, DataError> {
    let supervisor = app.state::<SidecarSlot>().current();
    let node = SidecarNode(|method: &str, params| {
        let timeout = if SLOW_METHODS.contains(&method) {
            HISTORY_CALL_TIMEOUT
        } else {
            NODE_CALL_TIMEOUT
        };
        ask(&supervisor, method, params, timeout)
    });
    let exchanges = SidecarExchanges::new(|method: &str, params| {
        ask(&supervisor, method, params, EXCHANGE_CALL_TIMEOUT)
    });
    let vault = app.state::<VaultHandle>();
    let now = iso_utc(SystemClock.now_ms());
    if let Kind::History = kind {
        let (history, events) = refresh_history_with(&vault, &node, sources, wallet_ids, &now);
        emit_events(app, events);
        return history;
    }
    if kind == Kind::Balances && wallet_ids.is_none() {
        history_before_discovery(app, &vault, &node, sources, &now);
    }
    // Own exchanges are read through their adapters (E09b).
    let (report, events) = with_adapter_side(app, supervisor.as_ref(), |side| {
        let exchanges = WithAdapters {
            node: &exchanges,
            side,
        };
        match (kind, wallet_ids) {
            (Kind::Balances, None) => {
                let (both, events) = refresh_all_with(&vault, &node, &exchanges, sources, &now);
                (both.map(|both| (both.0, Some((both.1, true)))), events)
            }
            (Kind::Balances, Some(ids)) => {
                let (wallets, events) =
                    refresh_portfolio_with(&vault, &node, sources, Some(ids), &now);
                (wallets.map(|w| (w, None)), events)
            }
            (Kind::Exchanges(only), _) => {
                let whole = only.is_none();
                let (both, events) =
                    refresh_exchange_values_with(&vault, &node, &exchanges, only, &now);
                (both.map(|both| (both.0, Some((both.1, whole)))), events)
            }
            (Kind::History, _) => (Err(DataError::Storage), Vec::new()),
        }
    });
    emit_events(app, events);
    let (report, exchanges) = report?;
    ran(app, sources, &report, exchanges.as_ref(), &now);
    Ok(report)
}

/// A balance refresh ran: the automatic one waits its period again and the indicator hears what answered.
fn ran(
    app: &AppHandle,
    sources: &[Source],
    report: &RefreshReport,
    exchanges: Option<&(ExchangeReport, bool)>,
    now: &str,
) {
    app.state::<AutoRefresh>().ran(SystemClock.now_ms());
    let exchanges = exchanges.map(|(read, whole)| (read, *whole));
    record(app, sources, report, exchanges, now);
}

/// The daily token search (N09) reads every wallet's history first: EVM finds its tokens there.
fn history_before_discovery(
    app: &AppHandle,
    vault: &VaultHandle,
    node: &dyn DataNode,
    sources: &[Source],
    now: &str,
) {
    if discovery_due(app, vault, now) {
        let (_, events) = refresh_history_with(vault, node, sources, None, now);
        emit_events(app, events);
    }
}

/// Whether the daily token search is due (a locked vault: not now).
fn discovery_due(app: &AppHandle, vault: &VaultHandle, now: &str) -> bool {
    let (database, events) = open_database(vault);
    emit_events(app, events);
    database.is_ok_and(|db| tokens::discovery_due(&db, now).unwrap_or(false))
}

/// The automatic refresh (`auto.rs`): every wallet, through the same gate as the button.
pub fn refresh_balances_now(app: &AppHandle) -> Result<RefreshReport, DataError> {
    run(app, Kind::Balances, None)
}

async fn spawn(
    app: AppHandle,
    kind: Kind,
    wallet_ids: Option<Vec<String>>,
) -> Result<RefreshReport, DataError> {
    let task = tauri::async_runtime::spawn_blocking(move || run(&app, kind, wallet_ids.as_deref()));
    task.await.unwrap_or(Err(DataError::Storage))
}

/// Reads the balances of the wallets (all of them without `walletIds`; EVM and Bitcoin, N03) at every source and
/// stores them, then the USD prices; values the portfolio and writes its snapshot. A silent price source is named in
/// `failed`.
#[tauri::command]
#[specta::specta]
pub async fn refresh_balances(
    app: AppHandle,
    wallet_ids: Option<Vec<String>>,
) -> Result<RefreshReport, DataError> {
    spawn(app, Kind::Balances, wallet_ids).await
}

/// Reads the spot balances of the accounts of one exchange (every exchange without `exchange`), then the USD prices,
/// and values them (E04, ADR 0062). An exchange whose accounts did not all answer is named in `failed`.
#[tauri::command]
#[specta::specta]
pub async fn refresh_exchange_balances(
    app: AppHandle,
    exchange: Option<String>,
) -> Result<RefreshReport, DataError> {
    let only = match exchange {
        Some(name) => Some(Venue::parse(&name).ok_or(DataError::Storage)?),
        None => None,
    };
    spawn(app, Kind::Exchanges(only), None).await
}

/// Reads the history of the wallets (all of them without `walletIds`; EVM and Bitcoin, N03) from every explorer and
/// stores it.
#[tauri::command]
#[specta::specta]
pub async fn refresh_history(
    app: AppHandle,
    wallet_ids: Option<Vec<String>>,
) -> Result<RefreshReport, DataError> {
    spawn(app, Kind::History, wallet_ids).await
}
