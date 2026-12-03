//! Balances and history of the wallets (N02, ADR 0038): read through the sidecar, stored with their time. A source
//! that does not answer writes nothing, so the last data stays (D5). EVM sources are read here; a Bitcoin source
//! (N03, ADR 0054) by `btc_data` and a Solana one (N04, ADR 0055) by `sol_data`, in the same refresh and into the
//! same tables.

mod app;
mod auto;
mod balances;
mod gate;
mod history;
mod node;
mod normalize;
mod portfolio;
mod tokens;

pub use app::{BalancesRefresh, refresh_balances, refresh_exchange_balances, refresh_history};
pub use auto::{AUTO_REFRESH_PERIOD, AutoRefresh, spawn_auto_refresh};
pub use balances::refresh_balances_with;
pub use gate::RefreshGate;
pub use history::refresh_history_with;
pub use node::{
    BalancesReply, Cursor, EvmDataNode, HistoryItems, HistoryKind, HistoryPage, RawTransaction,
    RawTransfer,
};
pub use portfolio::{
    PortfolioNode, refresh_all_with, refresh_exchange_values_with, refresh_portfolio_with,
};
pub use tokens::{Token, tokens_of};

use serde::Serialize;
use specta::Type;

use super::VaultHandle;
use super::btc_data::BitcoinNode;
use super::cosmos_data::CosmosNode;
use super::sol_data::SolanaNode;
use super::sui_data::SuiNode;
use super::tokens::FoundNode;
use super::ton_data::TonNode;
use crate::db::{Database, DbError, Wallet, Wallets};
use crate::signer::{bitcoin, cosmos, evm, solana, sui, ton};
use crate::vault::{VaultEvent, VaultState};

/// A node that reads EVM, Bitcoin, Solana, TON, Cosmos and Sui data (the sidecar does all), from several threads at
/// once.
pub trait DataNode:
    EvmDataNode + BitcoinNode + SolanaNode + TonNode + CosmosNode + SuiNode + FoundNode + Sync
{
}

impl<T: EvmDataNode + BitcoinNode + SolanaNode + TonNode + CosmosNode + SuiNode + FoundNode + Sync>
    DataNode for T
{
}

/// What one refresh did: rows written and the sources that did not answer (their data stays as it was).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RefreshReport {
    pub written: u32,
    pub failed: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum DataError {
    Locked,
    /// A named wallet is not a stored wallet of a network with data (EVM, Bitcoin, Solana, TON, Cosmos, Sui).
    UnknownWallet,
    /// Another refresh is running.
    Busy,
    Storage,
}

type Outcome<T> = (Result<T, DataError>, Vec<VaultEvent>);

fn from_db(error: DbError) -> DataError {
    match error {
        DbError::Closed => DataError::Locked,
        _ => DataError::Storage,
    }
}

/// The database of an unlocked vault, taken under the lock and used after it (a node may take seconds).
fn open_database(vault: &VaultHandle) -> Outcome<Database> {
    let (result, events) = vault.call(|v| {
        Ok(matches!(v.status()?, VaultState::Unlocked).then(|| v.store_mut().database()))
    });
    let result = match result {
        Ok(Some(database)) => Ok(database),
        Ok(None) => Err(DataError::Locked),
        Err(_) => Err(DataError::Storage),
    };
    (result, events)
}

/// The wallets to read: all of them, or the named ones (each must be a stored wallet of a network with data).
fn selected_wallets(database: &Database, ids: Option<&[String]>) -> Result<Vec<Wallet>, DataError> {
    let readable: Vec<Wallet> = Wallets::new(database.clone())
        .list()
        .map_err(from_db)?
        .into_iter()
        .filter(|w| {
            let readable = [
                evm::CHAIN_KEY,
                bitcoin::CHAIN_KEY,
                solana::CHAIN_KEY,
                cosmos::CHAIN_KEY,
                ton::CHAIN_KEY,
                sui::CHAIN_KEY,
            ];
            readable.contains(&w.chain_key.as_str())
        })
        .collect();
    let Some(ids) = ids else {
        return Ok(readable);
    };
    if !ids.iter().all(|id| readable.iter().any(|w| &w.id == id)) {
        return Err(DataError::UnknownWallet);
    }
    Ok(readable
        .into_iter()
        .filter(|w| ids.contains(&w.id))
        .collect())
}

/// The wallets of one stored network key (`evm`, `bitcoin`, `solana`, `cosmos`, `ton` or `sui`).
fn of_chain(wallets: &[Wallet], chain_key: &str) -> Vec<Wallet> {
    wallets
        .iter()
        .filter(|w| w.chain_key == chain_key)
        .cloned()
        .collect()
}

#[cfg(test)]
mod auto_tests;
#[cfg(test)]
mod balances_tests;
#[cfg(test)]
mod bitcoin_tests;
#[cfg(test)]
mod cosmos_tests;
#[cfg(test)]
mod exchanges_tests;
#[cfg(test)]
mod fake_btc;
#[cfg(test)]
mod fake_cosmos;
#[cfg(test)]
mod fake_node;
#[cfg(test)]
mod fake_sol;
#[cfg(test)]
mod fake_sui;
#[cfg(test)]
mod fake_ton;
#[cfg(test)]
mod history_tests;
#[cfg(test)]
mod node_tests;
#[cfg(test)]
mod normalize_tests;
#[cfg(test)]
mod parallel_tests;
#[cfg(test)]
mod portfolio_tests;
#[cfg(test)]
mod solana_tests;
#[cfg(test)]
mod sui_tests;
#[cfg(test)]
mod ton_tests;
