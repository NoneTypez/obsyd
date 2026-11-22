//! Sui history (N07, ADR 0058): every wallet's one feed (the transactions that affected it: sent and received alike)
//! page by page from the newest, as the other feeds are read. A feed stops at its last page, at a page that holds a
//! settled transaction already stored, or after `MAX_PAGES`. The first service failure ends the source; what was
//! stored stays.

use super::SuiNode;
use super::normalize::rows;
use crate::commands::evm_data::{Token, tokens_of};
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

/// Reads the feed of one wallet; `Ok(false)` when the service fell silent.
fn read_feed(
    store: &Transactions,
    node: &dyn SuiNode,
    api_url: &str,
    wallet: &Wallet,
    listed: &[Token],
    written: &mut u32,
) -> Result<bool, DbError> {
    let coins: Vec<String> = listed.iter().map(|t| t.address.clone()).collect();
    let mut cursor: Option<String> = None;
    for _ in 0..MAX_PAGES {
        let Ok(page) = node.sui_history(api_url, &wallet.address, &coins, cursor.as_deref()) else {
            return Ok(false);
        };
        let rows: Vec<NewTransaction> = page
            .items
            .iter()
            .flat_map(|tx| rows(&wallet.id, tx, listed))
            .collect();
        let stop_here = known(store, &rows)?;
        let count = store.write(&rows)?;
        *written += u32::try_from(count).unwrap_or(u32::MAX);
        match page.next {
            Some(next) if !stop_here => cursor = Some(next),
            _ => break,
        }
    }
    Ok(true)
}

/// Reads the history of the wallets at the source; `Ok(false)` when it fell silent (it is named in the report).
pub fn read_source(
    store: &Transactions,
    node: &dyn SuiNode,
    source: &Source,
    wallets: &[Wallet],
    written: &mut u32,
) -> Result<bool, DbError> {
    let Some(api_url) = source.history_url.as_deref() else {
        return Ok(true);
    };
    let listed = tokens_of(&source.network_key());
    for wallet in wallets {
        if !read_feed(store, node, api_url, wallet, listed, written)? {
            return Ok(false);
        }
    }
    Ok(true)
}
