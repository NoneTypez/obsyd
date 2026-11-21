//! Balances and history of EVM wallets (N02, ADR 0038): read through the sidecar, stored with their time. A source
//! that does not answer writes nothing, so the last data stays (D5).

mod app;
mod auto;
mod balances;
mod gate;
mod history;
mod node;
mod normalize;
mod portfolio;
mod tokens;

pub use app::{BalancesRefresh, refresh_evm_balances, refresh_evm_history};
pub use auto::{AUTO_REFRESH_PERIOD, AutoRefresh, spawn_auto_refresh};
pub use balances::refresh_balances_with;
pub use gate::RefreshGate;
pub use history::refresh_history_with;
pub use node::{
    BalancesReply, Cursor, EvmDataNode, HistoryItems, HistoryKind, HistoryPage, RawTransaction,
    RawTransfer,
};
pub use portfolio::{PortfolioNode, refresh_portfolio_with};
pub use tokens::{Token, tokens_of};

use serde::Serialize;
use specta::Type;

use super::VaultHandle;
use crate::db::{Database, DbError, Wallet, Wallets};
use crate::signer::evm::CHAIN_KEY;
use crate::vault::{VaultEvent, VaultState};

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
    /// A named wallet is not a stored EVM wallet.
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

/// The EVM wallets to read: all of them, or the named ones (each must be a stored EVM wallet).
fn selected_wallets(database: &Database, ids: Option<&[String]>) -> Result<Vec<Wallet>, DataError> {
    let evm: Vec<Wallet> = Wallets::new(database.clone())
        .list()
        .map_err(from_db)?
        .into_iter()
        .filter(|wallet| wallet.chain_key == CHAIN_KEY)
        .collect();
    let Some(ids) = ids else {
        return Ok(evm);
    };
    if !ids.iter().all(|id| evm.iter().any(|w| &w.id == id)) {
        return Err(DataError::UnknownWallet);
    }
    Ok(evm.into_iter().filter(|w| ids.contains(&w.id)).collect())
}

#[cfg(test)]
mod auto_tests;
#[cfg(test)]
mod balances_tests;
#[cfg(test)]
mod fake_node;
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
