//! The window commands of the exchanges screen (E02, ADR 0060). `connect_exchange` is the one command that takes
//! an API secret and a passphrase from the window; nothing it or any other command returns carries them back
//! (`tests/bindings.rs`).

use serde::Deserialize;
use specta::Type;
use tauri::{AppHandle, Manager, State};
use zeroize::Zeroizing;

use super::manage::{ConnectedExchange, ExchangeList};
use super::node::{EXCHANGE_CALL_TIMEOUT, SidecarExchanges};
use super::{
    ConnectExchange, ExchangeError, connect_checked_with, disconnect_with, forget_with, list_with,
};
use crate::commands::vault::emit_events;
use crate::commands::{SidecarSlot, VaultHandle};
use crate::sidecar::SidecarError;

/// What the person typed into the connect dialog. `passphrase` only for OKX and KuCoin. No `Debug`: it holds the
/// secret, which moves into a wiped buffer as soon as the command runs.
#[derive(Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ConnectExchangeRequest {
    pub exchange: String,
    pub label: String,
    pub api_key: String,
    pub api_secret: String,
    pub passphrase: Option<String>,
}

impl From<ConnectExchangeRequest> for ConnectExchange {
    fn from(request: ConnectExchangeRequest) -> Self {
        Self {
            exchange: request.exchange,
            label: request.label,
            api_key: request.api_key,
            secret: Zeroizing::new(request.api_secret),
            passphrase: request.passphrase.map(Zeroizing::new),
        }
    }
}

/// The connected exchanges with their counts, and the number of wallets.
#[tauri::command]
#[specta::specta]
pub async fn list_exchanges(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
) -> Result<ExchangeList, ExchangeError> {
    let (result, events) = list_with(&vault);
    emit_events(&app, events);
    result
}

/// «Check key»: stores the account, asks the exchange for the key's rights, removes the account on a refusal.
#[tauri::command]
#[specta::specta]
pub async fn connect_exchange(
    app: AppHandle,
    request: ConnectExchangeRequest,
) -> Result<ConnectedExchange, ExchangeError> {
    let request = ConnectExchange::from(request);
    let task = tauri::async_runtime::spawn_blocking(move || {
        let supervisor = app.state::<SidecarSlot>().current();
        let node = SidecarExchanges::new(|method: &str, params| match &supervisor {
            Some(supervisor) => supervisor.call(method, params, EXCHANGE_CALL_TIMEOUT),
            None => Err(SidecarError::NotRunning),
        });
        let (result, events) = connect_checked_with(&app.state::<VaultHandle>(), &node, request);
        emit_events(&app, events);
        result
    });
    task.await.unwrap_or(Err(ExchangeError::Refused))
}

/// «Cancel» after a good check: forgets the account just connected.
#[tauri::command]
#[specta::specta]
pub async fn forget_exchange_account(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    id: String,
) -> Result<(), ExchangeError> {
    let (result, events) = forget_with(&vault, &id);
    emit_events(&app, events);
    result
}

/// «Disconnect»: every account of the exchange, its keys and deposit addresses. This cannot be undone.
#[tauri::command]
#[specta::specta]
pub async fn disconnect_exchange(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    exchange: String,
) -> Result<(), ExchangeError> {
    let (result, events) = disconnect_with(&vault, &exchange);
    emit_events(&app, events);
    result
}
