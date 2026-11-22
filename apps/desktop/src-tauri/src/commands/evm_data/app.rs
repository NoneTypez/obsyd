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
    DataError, RefreshGate, RefreshReport, open_database, refresh_history_with,
    refresh_portfolio_with,
};
use crate::commands::net::{
    NetMonitor, NetStatusChanged, Source, iso_utc, resolve_sources, wake_net_monitor,
};
use crate::commands::vault::emit_events;
use crate::commands::{NODE_CALL_TIMEOUT, SidecarNode, SidecarSlot, VaultHandle};
use crate::sidecar::SidecarError;
use crate::vault::{Clock, SystemClock};

/// One page of history may wait out a rate limit (up to 10 s) between two requests of up to 30 s each.
const HISTORY_CALL_TIMEOUT: Duration = Duration::from_secs(80);
/// The questions that go to an explorer paced at one request per 350 ms: a history page, ten Bitcoin addresses of
/// a balance question (N03), every Solana question (N04: several paced batches each), every TON question (N05:
/// paced at 1.1 s a request) and the Cosmos balances and history (N06: one paced request a wallet; a busy account's
/// page takes the public node seconds) and the Sui balances and history (N07: paced GraphQL requests).
const SLOW_METHODS: [&str; 12] = [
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
];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Kind {
    Balances,
    History,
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
    let balances = kind == Kind::Balances;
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
        match &supervisor {
            Some(supervisor) => supervisor.call(method, params, timeout),
            None => Err(SidecarError::NotRunning),
        }
    });
    let vault = app.state::<VaultHandle>();
    let now = iso_utc(SystemClock.now_ms());
    let (report, events) = match kind {
        Kind::Balances => refresh_portfolio_with(&vault, &node, sources, wallet_ids, &now),
        Kind::History => refresh_history_with(&vault, &node, sources, wallet_ids, &now),
    };
    emit_events(app, events);
    if let (Kind::Balances, Ok(report)) = (kind, &report) {
        app.state::<AutoRefresh>().ran(SystemClock.now_ms());
        if let Some(status) = app
            .state::<NetMonitor>()
            .record_refresh(sources, report, &now)
        {
            let _ = NetStatusChanged { status }.emit(app);
        }
    }
    report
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
