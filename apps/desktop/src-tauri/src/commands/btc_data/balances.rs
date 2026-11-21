//! Bitcoin balances (N03, ADR 0054): every wallet's address at the Esplora, ten a question (the sidecar paces them
//! one per 350 ms); a source answers whole or not at all. The balance counts the mempool, so a payment shows before
//! its block.

use super::{BitcoinNode, DECIMALS};
use crate::commands::net::Source;
use crate::db::{BalanceUpdate, Wallet};

/// Addresses per `btc.balances` question: about four seconds of paced requests.
pub const CHUNK: usize = 10;

/// The satoshi of every wallet, in order; `None` when the source did not answer whole or its sums do not add up.
pub fn ask(node: &dyn BitcoinNode, source: &Source, wallets: &[Wallet]) -> Option<Vec<u64>> {
    let mut totals = Vec::with_capacity(wallets.len());
    for chunk in wallets.chunks(CHUNK) {
        let addresses: Vec<String> = chunk.iter().map(|w| w.address.clone()).collect();
        let sums = node.btc_balances(&source.rpc_url, &addresses).ok()?;
        for sum in sums {
            totals.push(sum.total()?);
        }
    }
    Some(totals)
}

/// The rows of an answer: the coin of every wallet, kept at zero (every wallet gets a time).
pub fn updates(source: &Source, wallets: &[Wallet], totals: &[u64]) -> Vec<BalanceUpdate> {
    wallets
        .iter()
        .zip(totals)
        .map(|(wallet, total)| BalanceUpdate {
            wallet_id: wallet.id.clone(),
            chain_key: source.network_key(),
            asset: source.symbol.clone(),
            amount_raw: total.to_string(),
            decimals: DECIMALS,
            keep_zero: true,
        })
        .collect()
}
