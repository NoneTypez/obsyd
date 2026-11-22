//! Cosmos history (N06, ADR 0057): every wallet's two feeds (what it spent, what it received) page by page from the
//! newest, as the other feeds are read. A transaction in both feeds is one row: the store keeps one per hash and asset.
//! A feed stops at its last page, at a page that holds a settled transaction already stored, or after `MAX_PAGES`.
//! The first node failure ends the source; what was stored stays.

use super::normalize::rows;
use super::{CosmosNode, Feed};
use crate::commands::net::Source;
use crate::db::{DbError, NewTransaction, Transactions, Wallet};

/// The most pages one refresh reads of one feed (25 transactions a page).
pub const MAX_PAGES: usize = 20;

fn known(store: &Transactions, rows: &[NewTransaction]) -> Result<bool, DbError> {
    for row in rows {
        if store.is_settled(&row.wallet_id, &row.chain_key, &row.hash, &row.asset)? {
            return Ok(true);
        }
    }
    Ok(false)
}

/// Reads one feed of one wallet; `Ok(false)` when the node fell silent.
fn read_feed(
    store: &Transactions,
    node: &dyn CosmosNode,
    api_url: &str,
    wallet: &Wallet,
    feed: Feed,
    written: &mut u32,
) -> Result<bool, DbError> {
    let mut page = 1;
    loop {
        let Ok(answer) = node.cosmos_history(api_url, &wallet.address, feed, page) else {
            return Ok(false);
        };
        let rows: Vec<NewTransaction> = answer
            .items
            .iter()
            .flat_map(|tx| rows(&wallet.id, tx))
            .collect();
        let stop_here = known(store, &rows)?;
        let count = store.write(&rows)?;
        *written += u32::try_from(count).unwrap_or(u32::MAX);
        match answer.next {
            Some(next) if !stop_here => page = next,
            _ => return Ok(true),
        }
    }
}

/// Reads the history of the wallets at the source; `Ok(false)` when it fell silent (it is named in the report).
pub fn read_source(
    store: &Transactions,
    node: &dyn CosmosNode,
    source: &Source,
    wallets: &[Wallet],
    written: &mut u32,
) -> Result<bool, DbError> {
    let Some(api_url) = source.history_url.as_deref() else {
        return Ok(true);
    };
    for wallet in wallets {
        for feed in Feed::BOTH {
            if !read_feed(store, node, api_url, wallet, feed, written)? {
                return Ok(false);
            }
        }
    }
    Ok(true)
}
