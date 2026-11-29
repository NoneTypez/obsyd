//! The window commands of the exchanges screen (E02, ADR 0060) and of an exchange card (E03, ADR 0061).
//! `connect_exchange`, `add_exchange_subaccount` and `replace_exchange_keys` take an API secret and a passphrase
//! from the window; nothing they or any other command return carries them back
//! (`tests/bindings.rs`).

use std::sync::Arc;

use serde::Deserialize;
use specta::Type;
use tauri::{AppHandle, Manager, State};
use zeroize::Zeroizing;

use super::manage::{ConnectedExchange, ExchangeList};
use super::node::ExchangeNode;
use super::node::{EXCHANGE_CALL_TIMEOUT, SidecarExchanges};
use super::{
    AccountRow, ConnectExchange, ExchangeError, KeyPermissions, NewKeys, NewSubaccount,
    add_subaccount_with, card_with, connect_checked_with, disconnect_with, forget_with, list_with,
    replace_keys_with,
};
use crate::commands::vault::emit_events;
use crate::commands::{SidecarSlot, VaultHandle};
use crate::sidecar::{SidecarError, Supervisor};
use crate::vault::VaultEvent;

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

/// What the person typed into «Add subaccount keys» (E03). No `Debug`: it holds the secret.
#[derive(Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AddSubaccountRequest {
    pub exchange: String,
    pub label: String,
    pub uid: String,
    pub api_key: String,
    pub api_secret: String,
    pub passphrase: Option<String>,
}

impl From<AddSubaccountRequest> for NewSubaccount {
    fn from(request: AddSubaccountRequest) -> Self {
        Self {
            exchange: request.exchange,
            label: request.label,
            uid: request.uid,
            keys: NewKeys {
                api_key: request.api_key,
                secret: Zeroizing::new(request.api_secret),
                passphrase: request.passphrase.map(Zeroizing::new),
            },
        }
    }
}

/// The new keys of «Change keys» (E03). No `Debug`: it holds the secret.
#[derive(Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ReplaceKeysRequest {
    pub id: String,
    pub api_key: String,
    pub api_secret: String,
    pub passphrase: Option<String>,
}

impl From<ReplaceKeysRequest> for NewKeys {
    fn from(request: ReplaceKeysRequest) -> Self {
        Self {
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

/// Runs `flow` with what runs own exchange adapters in the application (E09): the sidecar, the folder of installed
/// plugins, the calls in flight and the system clock; no test seam.
pub fn with_adapter_side<T>(
    app: &AppHandle,
    supervisor: Option<&Arc<Supervisor>>,
    flow: impl FnOnce(super::AdapterSide<'_>) -> T,
) -> T {
    // Own exchange adapters (E09): their call waits for the adapter's minute.
    let ask = |method: &str, params, wait| match supervisor {
        Some(supervisor) => supervisor.call(method, params, wait),
        None => Err(SidecarError::NotRunning),
    };
    let root = app.state::<crate::commands::PluginRoot>();
    let calls = app.state::<super::AdapterCalls>();
    let now = || crate::vault::Clock::now_ms(&crate::vault::SystemClock);
    flow(super::AdapterSide {
        ask: &ask,
        root: &root.0,
        calls: &calls,
        now_ms: &now,
        via: None,
    })
}

/// Runs `flow` on a blocking thread with the sidecar as the exchange node, outside the vault lock.
pub(super) async fn with_node<T: Send + 'static>(
    app: AppHandle,
    flow: impl FnOnce(&VaultHandle, &dyn ExchangeNode) -> (Result<T, ExchangeError>, Vec<VaultEvent>)
    + Send
    + 'static,
) -> Result<T, ExchangeError> {
    let task = tauri::async_runtime::spawn_blocking(move || {
        let supervisor = app.state::<SidecarSlot>().current();
        let node = SidecarExchanges::new(|method: &str, params| match &supervisor {
            Some(supervisor) => supervisor.call(method, params, EXCHANGE_CALL_TIMEOUT),
            None => Err(SidecarError::NotRunning),
        });
        let (result, events) = with_adapter_side(&app, supervisor.as_ref(), |side| {
            let node = super::WithAdapters { node: &node, side };
            flow(&app.state::<VaultHandle>(), &node)
        });
        emit_events(&app, events);
        result
    });
    task.await.unwrap_or(Err(ExchangeError::Refused))
}

/// «Check key»: stores the account, asks the exchange for the key's rights, removes the account on a refusal.
#[tauri::command]
#[specta::specta]
pub async fn connect_exchange(
    app: AppHandle,
    request: ConnectExchangeRequest,
) -> Result<ConnectedExchange, ExchangeError> {
    let request = ConnectExchange::from(request);
    with_node(app, move |vault, node| {
        connect_checked_with(vault, node, request)
    })
    .await
}

/// The accounts of one exchange, the main one first (E03).
#[tauri::command]
#[specta::specta]
pub async fn list_exchange_accounts(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    exchange: String,
) -> Result<Vec<AccountRow>, ExchangeError> {
    let (result, events) = card_with(&vault, &exchange);
    emit_events(&app, events);
    result
}

/// «Check key» of «Add subaccount keys»: stores the sub-account under the main account, checks it, removes it on a
/// refusal (E03).
#[tauri::command]
#[specta::specta]
pub async fn add_exchange_subaccount(
    app: AppHandle,
    request: AddSubaccountRequest,
) -> Result<ConnectedExchange, ExchangeError> {
    let request = NewSubaccount::from(request);
    with_node(app, move |vault, node| {
        add_subaccount_with(vault, node, request)
    })
    .await
}

/// «Change keys»: the new keys replace the old ones only once the exchange accepts them (E03).
#[tauri::command]
#[specta::specta]
pub async fn replace_exchange_keys(
    app: AppHandle,
    request: ReplaceKeysRequest,
) -> Result<KeyPermissions, ExchangeError> {
    let id = request.id.clone();
    let keys = NewKeys::from(request);
    with_node(app, move |vault, node| {
        replace_keys_with(vault, node, &id, keys)
    })
    .await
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
