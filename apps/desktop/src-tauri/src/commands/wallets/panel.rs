//! The panel of one wallet (W02, ADR 0043): its tokens over every network and its history, public data only.

use std::collections::HashMap;

use serde::Serialize;
use specta::Type;
use tauri::{AppHandle, State};

use super::WalletError;
use super::flow::{from_db, open_database};
use super::list::UsdAmount;
use crate::commands::net::{Source, resolve_sources};
use crate::commands::tokens::display_name;
use crate::commands::vault::emit_events;
use crate::commands::{AppVault, VaultHandle};
use crate::db::{
    self, Database, DbError, FoundTokens, HeldAsset, Transaction, Transactions, Usd, WalletDetail,
    Wallets,
};

/// The newest entries the panel reads; older ones stay in the database (and in the export).
const HISTORY_LIMIT: u32 = 500;

/// An exact token amount: `raw` smallest units with `decimals` of them after the point. Only the screen rounds.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TokenAmount {
    pub raw: String,
    pub decimals: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PanelToken {
    pub network: String,
    pub network_name: String,
    pub asset: String,
    pub amount: TokenAmount,
    pub price: Option<UsdAmount>,
    pub usd: Option<UsdAmount>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum TxDirection {
    In,
    Out,
    #[serde(rename = "self")]
    SelfTransfer,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum TxStatus {
    Confirmed,
    Failed,
    Pending,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PanelTx {
    pub network: String,
    pub network_name: String,
    pub hash: String,
    pub at: String,
    pub direction: TxDirection,
    pub asset: String,
    pub amount: TokenAmount,
    pub fee: Option<TokenAmount>,
    pub status: TxStatus,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct WalletPanel {
    pub tokens: Vec<PanelToken>,
    pub history: Vec<PanelTx>,
}

fn usd(value: Usd) -> UsdAmount {
    UsdAmount {
        raw: value.raw,
        decimals: value.decimals,
    }
}

/// The name of a network the core knows; a network it no longer knows shows its key.
fn network_name(sources: &[Source], key: &str) -> String {
    sources
        .iter()
        .find(|source| source.network_key() == key)
        .map_or_else(|| key.to_owned(), |source| source.name.clone())
}

fn is_native(sources: &[Source], held: &HeldAsset) -> bool {
    sources
        .iter()
        .any(|source| source.network_key() == held.chain_key && source.symbol == held.asset)
}

/// The native coin always (it pays the fees, so its zero matters); a token only while the wallet holds some.
fn token(sources: &[Source], held: HeldAsset) -> Option<PanelToken> {
    let zero = held.amount_raw.bytes().all(|digit| digit == b'0');
    if zero && !is_native(sources, &held) {
        return None;
    }
    Some(PanelToken {
        network_name: network_name(sources, &held.chain_key),
        network: held.chain_key,
        asset: held.asset,
        amount: TokenAmount {
            raw: held.amount_raw,
            decimals: held.decimals,
        },
        price: held.price.map(usd),
        usd: held.usd.map(usd),
    })
}

fn entry(sources: &[Source], tx: Transaction) -> PanelTx {
    PanelTx {
        network_name: network_name(sources, &tx.chain_key),
        network: tx.chain_key,
        hash: tx.hash,
        at: tx.ts,
        direction: match tx.direction {
            db::TxDirection::In => TxDirection::In,
            db::TxDirection::Out => TxDirection::Out,
            db::TxDirection::SelfTransfer => TxDirection::SelfTransfer,
        },
        asset: tx.asset,
        amount: TokenAmount {
            raw: tx.amount_raw,
            decimals: tx.decimals,
        },
        fee: tx.fee.map(|fee| TokenAmount {
            raw: fee.raw,
            decimals: fee.decimals,
        }),
        status: match tx.status {
            db::TxStatus::Confirmed => TxStatus::Confirmed,
            db::TxStatus::Failed => TxStatus::Failed,
            db::TxStatus::Pending => TxStatus::Pending,
        },
    }
}

/// The names of the found tokens of the networks the panel shows (N09): asset → its name on screen.
fn found_names(
    database: &Database,
    held: &[HeldAsset],
    history: &[Transaction],
) -> Result<HashMap<(String, String), String>, WalletError> {
    let mut keys: Vec<&str> = held.iter().map(|h| h.chain_key.as_str()).collect();
    keys.extend(history.iter().map(|t| t.chain_key.as_str()));
    keys.sort_unstable();
    keys.dedup();
    let store = FoundTokens::new(database.clone());
    let mut names = HashMap::new();
    for key in keys {
        for (token, meta) in store.meta(key).map_err(from_db)? {
            let name = display_name(&token, meta.symbol.as_deref());
            names.insert((key.to_owned(), token), name);
        }
    }
    Ok(names)
}

pub fn panel_with(vault: &mut AppVault, wallet_id: &str) -> Result<WalletPanel, WalletError> {
    let database = open_database(vault)?;
    match Wallets::new(database.clone()).get(wallet_id) {
        Err(DbError::NotFound) => return Err(WalletError::UnknownWallet),
        other => other.map_err(from_db)?,
    };
    let sources = resolve_sources(Some(&database));
    let held = WalletDetail::new(database.clone())
        .assets(wallet_id)
        .map_err(from_db)?;
    let history = Transactions::new(database.clone())
        .for_wallet(wallet_id, HISTORY_LIMIT, 0)
        .map_err(from_db)?;
    let names = found_names(&database, &held, &history)?;
    let rename = |key: &str, asset: String| {
        names
            .get(&(key.to_owned(), asset.clone()))
            .cloned()
            .unwrap_or(asset)
    };
    Ok(WalletPanel {
        tokens: held
            .into_iter()
            .filter_map(|h| token(&sources, h))
            .map(|t| PanelToken {
                asset: rename(&t.network, t.asset.clone()),
                ..t
            })
            .collect(),
        history: history
            .into_iter()
            .map(|tx| entry(&sources, tx))
            .map(|t| PanelTx {
                asset: rename(&t.network, t.asset.clone()),
                ..t
            })
            .collect(),
    })
}

/// The tokens and the history of one wallet for its panel.
#[tauri::command]
#[specta::specta]
pub async fn wallet_panel(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    wallet_id: String,
) -> Result<WalletPanel, WalletError> {
    let (outer, events) = vault.call(|v| Ok(panel_with(v, &wallet_id)));
    emit_events(&app, events);
    outer.map_err(WalletError::from).and_then(|inner| inner)
}
