//! The panel of one wallet (W02, ADR 0043): its tokens over every network and its history, public data only.

use serde::Serialize;
use specta::Type;
use tauri::{AppHandle, State};

use super::WalletError;
use super::flow::{from_db, open_database};
use super::list::UsdAmount;
use super::panel_found::Found;
pub use super::panel_found::{FoundMark, HiddenToken};
use crate::commands::net::{Source, resolve_sources};
use crate::commands::vault::emit_events;
use crate::commands::{AppVault, VaultHandle};
use crate::db::{self, DbError, HeldAsset, Transaction, Transactions, Usd, WalletDetail, Wallets};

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
    /// A found token (N09) the person can hide; `null` for the native coin and the listed tokens.
    pub found: Option<FoundMark>,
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
    /// The found tokens the wallet holds that are hidden (W11).
    pub hidden: Vec<HiddenToken>,
}

fn usd(value: Usd) -> UsdAmount {
    UsdAmount {
        raw: value.raw,
        decimals: value.decimals,
    }
}

/// The name of a network the core knows; a network it no longer knows shows its key.
pub(super) fn network_name(sources: &[Source], key: &str) -> String {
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
        found: None,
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
    let hidden = WalletDetail::new(database.clone())
        .hidden_assets(wallet_id)
        .map_err(from_db)?;
    let keys = held.iter().chain(&hidden).map(|h| h.chain_key.as_str());
    let found = Found::read(
        &database,
        keys.chain(history.iter().map(|t| t.chain_key.as_str())),
    )?;
    Ok(WalletPanel {
        tokens: held
            .into_iter()
            .filter_map(|h| token(&sources, h))
            .map(|t| PanelToken {
                found: found.mark(&t.network, &t.asset),
                asset: found.name(&t.network, &t.asset),
                ..t
            })
            .collect(),
        history: history
            .into_iter()
            .map(|tx| entry(&sources, tx))
            .map(|t| PanelTx {
                asset: found.name(&t.network, &t.asset),
                ..t
            })
            .collect(),
        hidden: found.hidden(&sources, hidden),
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
