//! A single transfer from the wallets screen (WL-09, W07, ADR 0052). `quote_transfer` asks the node for the gas and
//! the fees and values the worst-case fee; `send_transfer` allows a run of one action (no project, Q65 A: the
//! recipient and the token contract on its allow list, the default spend limit, one hour), has the sidecar build and
//! send the transaction that the core signs (`sign_request`), and ends the run `done` or `failed`. The key never
//! leaves the vault; the window gets the fee, the total and the hash.

mod flow;
mod node;
mod receipt;
mod resolve;
mod watch;

pub use flow::{quote_with, send_watched, send_with};
pub(crate) use node::params as transfer_params;
pub use node::{FeeEstimate, RunRef, SEND_CALL_TIMEOUT, SendError, TransferCall, TransferNode};
pub use receipt::Receipt;
pub(crate) use receipt::{read_receipt, receipt_params};
#[cfg(test)]
use resolve::base_units;
pub(crate) use resolve::resolve;
pub use watch::{Looked, Watch, watch_with};

use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::{AppHandle, Manager};

use super::vault::emit_events;
use super::wallets::{TokenAmount, UsdAmount};
use super::{NODE_CALL_TIMEOUT, SidecarNode, SidecarSlot, VaultHandle};
use crate::runs::RunBook;
use crate::sidecar::SidecarError;
use crate::vault::{Clock, SystemClock, VaultEvent};

/// What to send: from a stored wallet, on a network (`evm:<chain id>`), the native coin or a listed token by its
/// symbol, to an address, an amount as the person typed it (`0.40`).
#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TransferRequest {
    pub wallet_id: String,
    pub network: String,
    pub asset: String,
    pub to: String,
    pub amount: String,
}

/// The worst-case fee (`gas × maxFeePerGas`) in the native coin and in USD, and the total of a native transfer.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TransferQuote {
    pub fee: TokenAmount,
    pub fee_usd: UsdAmount,
    /// The native coin the fee is paid in.
    pub symbol: String,
    /// Amount plus fee, for the native coin only (a token is a different asset).
    pub total: Option<TokenAmount>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TransferSent {
    pub hash: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum TransferError {
    Locked,
    UnknownWallet,
    /// A wallet, network or asset the core cannot send yet.
    Unsupported,
    BadAddress,
    BadAmount,
    /// The fee has no fresh USD price, so the run cannot check its spend limit.
    NoPrice,
    /// The core refused to sign: the transaction did not match its claim or its run.
    Refused,
    NetworkUnavailable,
    SidecarUnavailable,
    Storage,
}

type Flow<T> =
    dyn FnOnce(&AppHandle, &dyn TransferNode) -> (Result<T, TransferError>, Vec<VaultEvent>) + Send;

/// Runs a flow off the async workers with the sidecar of the application as the node; outside the vault lock.
async fn with_node<T: Send + 'static>(
    app: AppHandle,
    flow: Box<Flow<T>>,
) -> Result<T, TransferError> {
    let task = tauri::async_runtime::spawn_blocking(move || {
        let supervisor = app.state::<SidecarSlot>().current();
        let node = SidecarNode(|method: &str, params| match &supervisor {
            Some(supervisor) => {
                let wait = if method == "evm.send" {
                    SEND_CALL_TIMEOUT
                } else {
                    NODE_CALL_TIMEOUT
                };
                supervisor.call(method, params, wait)
            }
            None => Err(SidecarError::NotRunning),
        });
        let (result, events) = flow(&app, &node);
        emit_events(&app, events);
        result
    });
    task.await.unwrap_or(Err(TransferError::Storage))
}

/// The fee and the total of a transfer before it is signed.
#[tauri::command]
#[specta::specta]
pub async fn quote_transfer(
    app: AppHandle,
    request: TransferRequest,
) -> Result<TransferQuote, TransferError> {
    with_node(
        app,
        Box::new(move |app, node| {
            quote_with(
                &app.state::<VaultHandle>(),
                node,
                &request,
                SystemClock.now_ms(),
            )
        }),
    )
    .await
}

/// «Sign and send»: a run of one action signs the transfer in the core; the hash of the sent transaction comes back.
/// What became of it (the receipt, W07b) is asked afterwards on a thread of its own, so the dialog does not wait.
#[tauri::command]
#[specta::specta]
pub async fn send_transfer(
    app: AppHandle,
    request: TransferRequest,
) -> Result<TransferSent, TransferError> {
    with_node(
        app,
        Box::new(move |app, node| {
            let now = || SystemClock.now_ms();
            let after = |watch: Watch| spawn_watch(app.clone(), watch);
            send_watched(
                &app.state::<VaultHandle>(),
                &app.state::<RunBook>(),
                node,
                &request,
                &now,
                &after,
            )
        }),
    )
    .await
}

/// Follows a signed transfer until the network tells what became of it, with the sidecar of the application.
fn spawn_watch(app: AppHandle, watch: Watch) {
    let started = std::thread::Builder::new()
        .name("obsyd-transfer-receipt".to_owned())
        .spawn(move || {
            let supervisor = app.state::<SidecarSlot>().current();
            let node = SidecarNode(|method: &str, params| match &supervisor {
                Some(supervisor) => supervisor.call(method, params, NODE_CALL_TIMEOUT),
                None => Err(SidecarError::NotRunning),
            });
            let (database, events) = app
                .state::<VaultHandle>()
                .call(|v| Ok(v.store_mut().database()));
            emit_events(&app, events);
            let Ok(database) = database else { return };
            let now = || SystemClock.now_ms();
            watch_with(
                &app.state::<RunBook>(),
                &database,
                &node,
                &watch,
                watch.pace(),
                &now,
            );
        });
    drop(started);
}

#[cfg(test)]
pub(in crate::commands) mod tests;
#[cfg(test)]
mod tests_receipt;
#[cfg(test)]
pub(in crate::commands) mod tests_send;
