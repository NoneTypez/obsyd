//! Refreshing history (N02, ADR 0038): two feeds (transactions, ERC-20 transfers) of every wallet, page by page
//! from the newest. A feed stops at its last page, at a page that holds a settled entry already stored, or after
//! `MAX_PAGES`. The first explorer failure ends that source; what was stored stays.

use super::normalize::{self, transactions, transfers};
use super::tokens::tokens_of;
use super::{
    Cursor, DataError, DataNode, EvmDataNode, HistoryItems, HistoryKind, Outcome, RefreshReport,
    from_db, of_chain, open_database, selected_wallets,
};
use crate::commands::VaultHandle;
use crate::commands::btc_data::history as btc;
use crate::commands::cosmos_data::history as atom;
use crate::commands::net::{Source, SourceKind};
use crate::commands::prices::value_transactions;
use crate::commands::sol_data::history as sol;
use crate::commands::sui_data::history as sui;
use crate::commands::ton_data::history as ton;
use crate::db::{Database, NewTransaction, Transactions, Wallet};
use crate::signer::evm::EvmAddress;
use crate::signer::{bitcoin, cosmos, evm, solana, sui as sui_chain, ton as ton_chain};

/// The most pages one refresh reads of one feed (50 entries a page at Blockscout).
pub const MAX_PAGES: usize = 20;
const FEEDS: [HistoryKind; 2] = [HistoryKind::Transactions, HistoryKind::TokenTransfers];

/// Why a feed ended early: the explorer did not answer, or the database refused.
enum Stop {
    Silent,
    Failed(DataError),
}

fn rows(wallet: &normalize::Wallet<'_>, items: &HistoryItems) -> Result<Vec<NewTransaction>, Stop> {
    match items {
        HistoryItems::Transactions(items) => transactions(wallet, items),
        HistoryItems::TokenTransfers(items) => transfers(wallet, items),
    }
    .map_err(|_| Stop::Silent)
}

fn known(store: &Transactions, rows: &[NewTransaction]) -> Result<bool, Stop> {
    for row in rows {
        let settled = store.is_settled(&row.wallet_id, &row.chain_key, &row.hash, &row.asset);
        if settled.map_err(|e| Stop::Failed(from_db(e)))? {
            return Ok(true);
        }
    }
    Ok(false)
}

fn read_feed(
    store: &Transactions,
    node: &dyn EvmDataNode,
    api_url: &str,
    wallet: &normalize::Wallet<'_>,
    kind: HistoryKind,
    written: &mut u32,
) -> Result<(), Stop> {
    let address = wallet.address.to_string();
    let mut cursor: Option<Cursor> = None;
    for _ in 0..MAX_PAGES {
        let page = node
            .history(api_url, &address, kind, cursor.as_ref())
            .map_err(|_| Stop::Silent)?;
        let rows = rows(wallet, &page.items)?;
        let stop_here = known(store, &rows)?;
        let count = store.write(&rows).map_err(|e| Stop::Failed(from_db(e)))?;
        *written += u32::try_from(count).unwrap_or(u32::MAX);
        match page.next {
            Some(next) if !stop_here => cursor = Some(next),
            _ => break,
        }
    }
    Ok(())
}

fn read_source(
    store: &Transactions,
    node: &dyn EvmDataNode,
    source: &Source,
    api_url: &str,
    wallets: &[Wallet],
    now: &str,
    written: &mut u32,
) -> Result<(), Stop> {
    let key = source.network_key();
    for wallet in wallets {
        let address =
            EvmAddress::parse(&wallet.address).map_err(|_| Stop::Failed(DataError::Storage))?;
        let reading = normalize::Wallet {
            id: &wallet.id,
            address,
            network_key: &key,
            native_symbol: &source.symbol,
            tokens: tokens_of(&key),
            now,
        };
        for kind in FEEDS {
            read_feed(store, node, api_url, &reading, kind, written)?;
        }
    }
    Ok(())
}

/// Reads one source of either kind with the wallets of its kind.
fn read_any(
    store: &Transactions,
    node: &dyn DataNode,
    source: &Source,
    wallets: &[Wallet],
    now: &str,
    written: &mut u32,
) -> Result<(), Stop> {
    let Some(api_url) = source.history_url.as_deref() else {
        return Ok(());
    };
    match source.kind {
        SourceKind::Evm => {
            let evm = of_chain(wallets, evm::CHAIN_KEY);
            read_source(store, node, source, api_url, &evm, now, written)
        }
        SourceKind::Bitcoin => {
            let coins = of_chain(wallets, bitcoin::CHAIN_KEY);
            match btc::read_source(store, node, source, &coins, now, written) {
                Ok(true) => Ok(()),
                Ok(false) => Err(Stop::Silent),
                Err(error) => Err(Stop::Failed(from_db(error))),
            }
        }
        SourceKind::Solana => {
            let coins = of_chain(wallets, solana::CHAIN_KEY);
            match sol::read_source(store, node, source, &coins, written) {
                Ok(true) => Ok(()),
                Ok(false) => Err(Stop::Silent),
                Err(error) => Err(Stop::Failed(from_db(error))),
            }
        }
        SourceKind::Ton => {
            let coins = of_chain(wallets, ton_chain::CHAIN_KEY);
            match ton::read_source(store, node, source, &coins, written) {
                Ok(true) => Ok(()),
                Ok(false) => Err(Stop::Silent),
                Err(error) => Err(Stop::Failed(from_db(error))),
            }
        }
        SourceKind::Cosmos => {
            let accounts = of_chain(wallets, cosmos::CHAIN_KEY);
            match atom::read_source(store, node, source, &accounts, written) {
                Ok(true) => Ok(()),
                Ok(false) => Err(Stop::Silent),
                Err(error) => Err(Stop::Failed(from_db(error))),
            }
        }
        SourceKind::Sui => {
            let owners = of_chain(wallets, sui_chain::CHAIN_KEY);
            match sui::read_source(store, node, source, &owners, written) {
                Ok(true) => Ok(()),
                Ok(false) => Err(Stop::Silent),
                Err(error) => Err(Stop::Failed(from_db(error))),
            }
        }
    }
}

fn refresh(
    database: &Database,
    node: &dyn DataNode,
    sources: &[Source],
    wallet_ids: Option<&[String]>,
    now: &str,
) -> Result<RefreshReport, DataError> {
    let wallets = selected_wallets(database, wallet_ids)?;
    let store = Transactions::new(database.clone());
    let mut report = RefreshReport {
        written: 0,
        failed: Vec::new(),
    };
    for source in sources {
        match read_any(&store, node, source, &wallets, now, &mut report.written) {
            Ok(()) => {}
            Err(Stop::Silent) => report.failed.push(source.name.clone()),
            Err(Stop::Failed(error)) => return Err(error),
        }
    }
    if report.written > 0 {
        value_transactions(database, now).map_err(from_db)?;
    }
    Ok(report)
}

/// Reads the history of the wallets (every wallet when `wallet_ids` is `None`) from every source that has an
/// explorer, and stores it.
pub fn refresh_history_with(
    vault: &VaultHandle,
    node: &dyn DataNode,
    sources: &[Source],
    wallet_ids: Option<&[String]>,
    now: &str,
) -> Outcome<RefreshReport> {
    let (database, events) = open_database(vault);
    let report = database.and_then(|db| refresh(&db, node, sources, wallet_ids, now));
    (report, events)
}
