//! Bitcoin history (N03, ADR 0054): every wallet's transactions page by page from the newest, as the EVM feeds do:
//! a feed stops at its last page, at a page that holds a settled transaction already stored, or after
//! `MAX_PAGES`. The first explorer failure ends the source; what was stored stays.

use super::BitcoinNode;
use super::normalize::row;
use crate::commands::net::Source;
use crate::db::{DbError, NewTransaction, Transactions, Wallet};

/// The most pages one refresh reads of one wallet (the first holds up to 50 confirmed, the rest 25).
pub const MAX_PAGES: usize = 20;

fn known(store: &Transactions, rows: &[NewTransaction]) -> Result<bool, DbError> {
    for row in rows {
        if store.is_settled(&row.wallet_id, &row.chain_key, &row.hash, &row.asset)? {
            return Ok(true);
        }
    }
    Ok(false)
}

/// Reads one wallet; `Ok(false)` when the explorer fell silent.
fn read_wallet(
    store: &Transactions,
    node: &dyn BitcoinNode,
    api_url: &str,
    wallet: &Wallet,
    now: &str,
    written: &mut u32,
) -> Result<bool, DbError> {
    let mut after: Option<String> = None;
    for _ in 0..MAX_PAGES {
        let Ok(page) = node.btc_history(api_url, &wallet.address, after.as_deref()) else {
            return Ok(false);
        };
        let rows: Vec<NewTransaction> = page
            .items
            .iter()
            .map(|tx| row(&wallet.id, tx, now))
            .collect();
        let stop_here = known(store, &rows)?;
        let count = store.write(&rows)?;
        *written += u32::try_from(count).unwrap_or(u32::MAX);
        match page.next {
            Some(next) if !stop_here => after = Some(next),
            _ => break,
        }
    }
    Ok(true)
}

/// Reads the history of the wallets at the source; `Ok(false)` when it fell silent (it is named in the report).
pub fn read_source(
    store: &Transactions,
    node: &dyn BitcoinNode,
    source: &Source,
    wallets: &[Wallet],
    now: &str,
    written: &mut u32,
) -> Result<bool, DbError> {
    let Some(api_url) = source.history_url.as_deref() else {
        return Ok(true);
    };
    for wallet in wallets {
        if !read_wallet(store, node, api_url, wallet, now, written)? {
            return Ok(false);
        }
    }
    Ok(true)
}
