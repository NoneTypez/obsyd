//! TON history (N05, ADR 0056): every wallet's `actions` feed page by page from the newest, as the other feeds are
//! read. One feed holds TON and jettons alike (an incoming jetton names the owner, not only its jetton wallet). A feed
//! stops at its last page, at a page that holds a settled trace already stored, or after `MAX_PAGES`. The first API
//! failure ends the source; what was stored stays.

use super::TonNode;
use super::normalize::rows;
use crate::commands::evm_data::tokens_of;
use crate::commands::net::Source;
use crate::db::{DbError, NewTransaction, Transactions, Wallet};
use crate::signer::ton::TonAddress;

/// The most pages one refresh reads of one feed (25 actions a page).
pub const MAX_PAGES: usize = 20;

fn known(store: &Transactions, rows: &[NewTransaction]) -> Result<bool, DbError> {
    for row in rows {
        if store.is_settled(&row.wallet_id, &row.chain_key, &row.hash, &row.asset)? {
            return Ok(true);
        }
    }
    Ok(false)
}

/// Reads one wallet's feed; `Ok(false)` when the API fell silent.
fn read_feed(
    store: &Transactions,
    node: &dyn TonNode,
    source: &Source,
    api_url: &str,
    wallet: &Wallet,
    written: &mut u32,
) -> Result<bool, DbError> {
    let Ok(address) = TonAddress::parse(&wallet.address) else {
        return Ok(true);
    };
    let listed = tokens_of(&source.network_key());
    let mut cursor: Option<String> = None;
    for _ in 0..MAX_PAGES {
        let Ok(page) = node.ton_history(api_url, &address.raw(), cursor.as_deref()) else {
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
    node: &dyn TonNode,
    source: &Source,
    wallets: &[Wallet],
    written: &mut u32,
) -> Result<bool, DbError> {
    let Some(api_url) = source.history_url.as_deref() else {
        return Ok(true);
    };
    for wallet in wallets {
        if !read_feed(store, node, source, api_url, wallet, written)? {
            return Ok(false);
        }
    }
    Ok(true)
}
