//! Wallets of the vault (N01, ADR 0036): generation into the pool and the import of key lines. Only addresses and
//! public data come back; a key line is never repeated in a report, a log or an error.

mod flow;
mod list;
mod panel;

pub use flow::{MAX_COUNT as MAX_GENERATE, generate_with, import_evm_lines_with};
pub use list::{UsdAmount, WalletRow, list_wallets, list_with};
pub use panel::wallet_panel;

use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::{AppHandle, State};

use super::VaultHandle;
use super::vault::emit_events;
use crate::vault::VaultError;

/// The networks a wallet can belong to. N01 brings EVM; N03–N07 add the others.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum ChainKey {
    Evm,
}

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GenerateWallets {
    pub chain: ChainKey,
    pub count: u32,
}

/// A wallet that was just made: public data only.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CreatedWallet {
    pub id: String,
    pub chain_key: ChainKey,
    pub address: String,
}

/// Why one import line was not taken. The line itself is never kept.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum LineRefusal {
    Format,
    OutOfRange,
    Duplicate,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RefusedLine {
    /// From 1, as an editor counts.
    pub line: u32,
    pub reason: LineRefusal,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ImportReport {
    pub accepted: Vec<CreatedWallet>,
    pub refused: Vec<RefusedLine>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum WalletError {
    Locked,
    /// No wallet with this id.
    UnknownWallet,
    /// Generation takes 1 to 1000 wallets at a time.
    CountOutOfRange,
    Storage,
}

impl From<VaultError> for WalletError {
    fn from(error: VaultError) -> Self {
        match error {
            VaultError::Locked => Self::Locked,
            _ => Self::Storage,
        }
    }
}

/// Makes `count` new wallets of one network in the pool (1 to 1000). Keys stay in the vault.
#[tauri::command]
#[specta::specta]
pub async fn generate_wallets(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    request: GenerateWallets,
) -> Result<Vec<CreatedWallet>, WalletError> {
    let (outer, events) = vault.call(|v| Ok(flow::generate_with(v, &request)));
    emit_events(&app, events);
    outer.map_err(WalletError::from).and_then(|inner| inner)
}

#[cfg(test)]
mod list_tests;
#[cfg(test)]
mod panel_tests;
#[cfg(test)]
mod tests;
