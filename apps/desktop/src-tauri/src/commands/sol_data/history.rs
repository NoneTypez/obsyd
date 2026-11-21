//! Solana history (N04, ADR 0055): every wallet's feeds page by page from the newest, as the EVM feeds are read —
//! the wallet's own address and each of its token accounts of a listed mint (an incoming token transfer names the
//! token account, not the wallet). A feed stops at its last page, at a page that holds a settled transaction already
//! stored, or after `MAX_PAGES`. The first node failure ends the source; what was stored stays.

use super::SolanaNode;
use super::normalize::rows;
use crate::commands::evm_data::{Token, tokens_of};
use crate::commands::net::Source;
use crate::db::{DbError, NewTransaction, Transactions, Wallet};

/// The most pages one refresh reads of one feed (25 signatures a page).
pub const MAX_PAGES: usize = 20;

fn known(store: &Transactions, rows: &[NewTransaction]) -> Result<bool, DbError> {
    for row in rows {
        if store.is_settled(&row.wallet_id, &row.chain_key, &row.hash, &row.asset)? {
            return Ok(true);
        }
    }
    Ok(false)
}

struct Feed<'a> {
    rpc_url: &'a str,
    wallet: &'a Wallet,
    address: &'a str,
    listed: &'a [Token],
}

/// Reads one feed; `Ok(false)` when the node fell silent.
fn read_feed(
    store: &Transactions,
    node: &dyn SolanaNode,
    feed: &Feed<'_>,
    written: &mut u32,
) -> Result<bool, DbError> {
    let mut before: Option<String> = None;
    for _ in 0..MAX_PAGES {
        let asked = node.sol_history(
            feed.rpc_url,
            feed.address,
            &feed.wallet.address,
            before.as_deref(),
        );
        let Ok(page) = asked else {
            return Ok(false);
        };
        let rows: Vec<NewTransaction> = page
            .items
            .iter()
            .flat_map(|tx| rows(&feed.wallet.id, tx, feed.listed))
            .collect();
        let stop_here = known(store, &rows)?;
        let count = store.write(&rows)?;
        *written += u32::try_from(count).unwrap_or(u32::MAX);
        match page.next {
            Some(next) if !stop_here => before = Some(next),
            _ => break,
        }
    }
    Ok(true)
}

/// Reads the history of the wallets at the source; `Ok(false)` when it fell silent (it is named in the report).
pub fn read_source(
    store: &Transactions,
    node: &dyn SolanaNode,
    source: &Source,
    wallets: &[Wallet],
    written: &mut u32,
) -> Result<bool, DbError> {
    let Some(rpc_url) = source.history_url.as_deref() else {
        return Ok(true);
    };
    let listed = tokens_of(&source.network_key());
    let mints: Vec<String> = listed.iter().map(|t| t.address.clone()).collect();
    for wallet in wallets {
        let Ok(accounts) = node.sol_token_accounts(rpc_url, &wallet.address, &mints) else {
            return Ok(false);
        };
        let feeds =
            std::iter::once(wallet.address.as_str()).chain(accounts.iter().map(String::as_str));
        for address in feeds {
            let feed = Feed {
                rpc_url,
                wallet,
                address,
                listed,
            };
            if !read_feed(store, node, &feed, written)? {
                return Ok(false);
            }
        }
    }
    Ok(true)
}
