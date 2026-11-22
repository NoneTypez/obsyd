//! Cosmos balances (N06, ADR 0057): the node must be the Cosmos Hub (its chain id), then every wallet's uatom, 50
//! wallets a question (one paced request a wallet in the sidecar); a source answers whole or not at all. ATOM is
//! always written, so every wallet gets a time.

use super::{CosmosNode, DECIMALS, MAINNET_CHAIN_ID};
use crate::commands::net::Source;
use crate::db::{BalanceUpdate, Wallet};

/// Wallets per `cosmos.balances` question.
pub const CHUNK: usize = 50;

/// Every wallet's uatom, in order; `None` when the node is not the Hub or did not answer whole.
pub fn ask(node: &dyn CosmosNode, source: &Source, wallets: &[Wallet]) -> Option<Vec<u128>> {
    if node.cosmos_network(&source.rpc_url).ok()? != MAINNET_CHAIN_ID {
        return None;
    }
    let mut amounts = Vec::with_capacity(wallets.len());
    for chunk in wallets.chunks(CHUNK) {
        let addresses: Vec<String> = chunk.iter().map(|w| w.address.clone()).collect();
        amounts.extend(node.cosmos_balances(&source.rpc_url, &addresses).ok()?);
    }
    Some(amounts)
}

/// The rows of the answers: ATOM of every wallet, kept at zero.
pub fn updates(source: &Source, wallets: &[Wallet], amounts: &[u128]) -> Vec<BalanceUpdate> {
    wallets
        .iter()
        .zip(amounts)
        .map(|(wallet, uatom)| BalanceUpdate {
            wallet_id: wallet.id.clone(),
            chain_key: source.network_key(),
            asset: source.symbol.clone(),
            amount_raw: uatom.to_string(),
            decimals: DECIMALS,
            keep_zero: true,
        })
        .collect()
}
