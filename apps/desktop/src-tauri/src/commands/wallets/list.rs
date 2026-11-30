//! The wallet list of the screen (W01, ADR 0041): public data, the name of the profile, the exact value of the
//! valued balances over every network and the time of the oldest data. The window filters, searches and rounds.

use serde::Serialize;
use specta::Type;
use tauri::{AppHandle, State};

use super::WalletError;
use super::flow::{from_db, open_database};
use crate::commands::vault::emit_events;
use crate::commands::{AppVault, VaultHandle};
use crate::db::{WalletOverview, WalletSummary};

/// An exact USD amount: `raw` digits with `decimals` of them after the point. Only the screen rounds.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(serde::Deserialize))]
pub struct UsdAmount {
    pub raw: String,
    pub decimals: u32,
}

/// One wallet of the list.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct WalletRow {
    pub id: String,
    /// The stored network of the wallet (`evm`; N03–N07 add others), so the screen needs no change for them.
    pub chain: String,
    /// The whole address in its canonical form (EIP-55 for EVM).
    pub address: String,
    pub label: String,
    /// The name of the profile; `null` is the pool.
    pub profile: Option<String>,
    /// The id of the profile; `null` is the pool.
    pub profile_id: Option<String>,
    /// The sum of the valued balances over every network; `null` before any is valued.
    pub usd: Option<UsdAmount>,
    /// ISO 8601 UTC of the oldest data of the wallet; `null` before the first read.
    pub updated_at: Option<String>,
}

impl From<WalletSummary> for WalletRow {
    fn from(summary: WalletSummary) -> Self {
        Self {
            id: summary.id,
            chain: summary.chain_key,
            address: summary.address,
            label: summary.label,
            profile: summary.profile,
            profile_id: summary.profile_id,
            usd: summary.usd.map(|usd| UsdAmount {
                raw: usd.raw,
                decimals: usd.decimals,
            }),
            updated_at: summary.updated_at,
        }
    }
}

pub fn list_with(vault: &mut AppVault) -> Result<Vec<WalletRow>, WalletError> {
    let database = open_database(vault)?;
    let list = WalletOverview::new(database).list().map_err(from_db)?;
    Ok(list.into_iter().map(WalletRow::from).collect())
}

/// Every wallet of the vault for the wallets screen, in the order they were made.
#[tauri::command]
#[specta::specta]
pub async fn list_wallets(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
) -> Result<Vec<WalletRow>, WalletError> {
    let (outer, events) = vault.call(|v| Ok(list_with(v)));
    emit_events(&app, events);
    outer.map_err(WalletError::from).and_then(|inner| inner)
}
