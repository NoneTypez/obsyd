//! Own EVM networks (N01, ADR 0036): add one after its RPC confirms the chain id, list them, read the native
//! balance of a wallet there. The node is reached through the sidecar; only public data crosses.

mod flow;
pub(crate) mod node;

pub use flow::{add_chain_with, list_chains_with, native_balance_with};
pub use node::{EvmNode, NODE_CALL_TIMEOUT, NodeError, SidecarNode};

use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::{AppHandle, Manager};

use super::net::wake_net_monitor;
use super::vault::emit_events;
use super::{SidecarSlot, VaultHandle};
use crate::sidecar::SidecarError;
use crate::vault::VaultEvent;

/// A network to add. `chainId` is a whole number from 1 to 2^53 − 1: a `u64` in the core and on the wire, a plain
/// `number` in the bindings (`#[specta(type = u32)]` only names the TypeScript type; `f64` would add `| null`).
#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NewEvmNetwork {
    pub label: String,
    #[specta(type = u32)]
    pub chain_id: u64,
    pub rpc_url: String,
    pub symbol: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct EvmNetwork {
    pub id: String,
    pub label: String,
    #[specta(type = u32)]
    pub chain_id: u64,
    pub rpc_url: String,
    pub symbol: String,
}

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BalanceRequest {
    #[specta(type = u32)]
    pub chain_id: u64,
    pub wallet_id: String,
}

/// The native balance in the smallest unit (wei) as digits, with its scale and symbol.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NativeBalance {
    pub amount_raw: String,
    pub decimals: u32,
    pub symbol: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum ChainError {
    Locked,
    InvalidLabel,
    InvalidChainId,
    InvalidRpcUrl,
    InvalidSymbol,
    /// An own network with this chain id exists.
    ChainIdTaken,
    /// The RPC belongs to another chain.
    ChainIdMismatch {
        #[specta(type = u32)]
        reported: u64,
    },
    /// The RPC did not answer or answered with an error.
    NetworkUnavailable,
    /// The sidecar is not running (starting, restarting or given up).
    SidecarUnavailable,
    UnknownChain,
    UnknownWallet,
    Storage,
}

type Flow<T> =
    dyn FnOnce(&VaultHandle, &dyn EvmNode) -> (Result<T, ChainError>, Vec<VaultEvent>) + Send;

/// Runs a flow off the async workers (a node may take seconds) with the sidecar of the application as the node.
async fn with_node<T: Send + 'static>(app: AppHandle, flow: Box<Flow<T>>) -> Result<T, ChainError> {
    let task = tauri::async_runtime::spawn_blocking(move || {
        let supervisor = app.state::<SidecarSlot>().current();
        let node = SidecarNode(|method: &str, params| match &supervisor {
            Some(supervisor) => supervisor.call(method, params, NODE_CALL_TIMEOUT),
            None => Err(SidecarError::NotRunning),
        });
        let (result, events) = flow(&app.state::<VaultHandle>(), &node);
        emit_events(&app, events);
        result
    });
    task.await.unwrap_or(Err(ChainError::Storage))
}

/// Adds an own EVM network once its RPC reports the same chain id, then asks the connection indicator for a round
/// so the network shows there at once (W06, ADR 0047).
#[tauri::command]
#[specta::specta]
pub async fn add_evm_chain(
    app: AppHandle,
    network: NewEvmNetwork,
) -> Result<EvmNetwork, ChainError> {
    let added = with_node(
        app.clone(),
        Box::new(move |vault, node| add_chain_with(vault, node, network)),
    )
    .await;
    if added.is_ok() {
        wake_net_monitor(&app);
    }
    added
}

/// The own EVM networks in the order they were added.
#[tauri::command]
#[specta::specta]
pub async fn list_evm_chains(app: AppHandle) -> Result<Vec<EvmNetwork>, ChainError> {
    with_node(app, Box::new(|vault, _| list_chains_with(vault))).await
}

/// The native balance of a stored EVM wallet on an own network.
#[tauri::command]
#[specta::specta]
pub async fn evm_native_balance(
    app: AppHandle,
    request: BalanceRequest,
) -> Result<NativeBalance, ChainError> {
    with_node(
        app,
        Box::new(move |vault, node| native_balance_with(vault, node, request)),
    )
    .await
}

#[cfg(test)]
mod tests;
