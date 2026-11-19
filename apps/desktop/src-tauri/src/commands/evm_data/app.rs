//! The refresh commands (N02, ADR 0038; D01, ADR 0039): run off the async workers, one at a time, with the sidecar
//! as the node and the sources of this moment; a balance refresh also values the portfolio. The connection monitor
//! is woken afterwards (it reads the new data time).

use std::time::Duration;

use tauri::{AppHandle, Manager};

use super::{
    DataError, Outcome, PortfolioNode, RefreshGate, RefreshReport, open_database,
    refresh_history_with, refresh_portfolio_with,
};
use crate::commands::net::{iso_utc, resolve_sources, wake_net_monitor};
use crate::commands::vault::emit_events;
use crate::commands::{NODE_CALL_TIMEOUT, SidecarNode, SidecarSlot, VaultHandle};
use crate::sidecar::SidecarError;
use crate::vault::{Clock, SystemClock};

/// One page of history may wait out a rate limit (up to 10 s) between two requests of up to 30 s each.
const HISTORY_CALL_TIMEOUT: Duration = Duration::from_secs(80);

type Refresh = fn(
    &VaultHandle,
    &dyn PortfolioNode,
    &[crate::commands::net::Source],
    Option<&[String]>,
    &str,
) -> Outcome<RefreshReport>;

fn run(
    app: &AppHandle,
    refresh: Refresh,
    wallet_ids: Option<&[String]>,
) -> Result<RefreshReport, DataError> {
    let gate = app.state::<RefreshGate>();
    let _pass = gate.enter().ok_or(DataError::Busy)?;
    let vault = app.state::<VaultHandle>();
    let (database, events) = open_database(&vault);
    emit_events(app, events);
    let sources = resolve_sources(Some(&database?));
    let supervisor = app.state::<SidecarSlot>().current();
    let node = SidecarNode(|method: &str, params| {
        let timeout = if method == "evm.history" {
            HISTORY_CALL_TIMEOUT
        } else {
            NODE_CALL_TIMEOUT
        };
        match &supervisor {
            Some(supervisor) => supervisor.call(method, params, timeout),
            None => Err(SidecarError::NotRunning),
        }
    });
    let now = iso_utc(SystemClock.now_ms());
    let (report, events) = refresh(&vault, &node, &sources, wallet_ids, &now);
    emit_events(app, events);
    wake_net_monitor(app);
    report
}

async fn spawn(
    app: AppHandle,
    refresh: Refresh,
    wallet_ids: Option<Vec<String>>,
) -> Result<RefreshReport, DataError> {
    let task =
        tauri::async_runtime::spawn_blocking(move || run(&app, refresh, wallet_ids.as_deref()));
    task.await.unwrap_or(Err(DataError::Storage))
}

/// Reads the balances of the EVM wallets (all of them without `walletIds`) at every source and stores them, then
/// the USD prices; values the portfolio and writes its snapshot. A silent price source is named in `failed`.
#[tauri::command]
#[specta::specta]
pub async fn refresh_evm_balances(
    app: AppHandle,
    wallet_ids: Option<Vec<String>>,
) -> Result<RefreshReport, DataError> {
    spawn(app, refresh_portfolio_with, wallet_ids).await
}

/// Reads the history of the EVM wallets (all of them without `walletIds`) from every explorer and stores it.
#[tauri::command]
#[specta::specta]
pub async fn refresh_evm_history(
    app: AppHandle,
    wallet_ids: Option<Vec<String>>,
) -> Result<RefreshReport, DataError> {
    spawn(
        app,
        |vault, node, sources, ids, now| refresh_history_with(vault, node, sources, ids, now),
        wallet_ids,
    )
    .await
}
