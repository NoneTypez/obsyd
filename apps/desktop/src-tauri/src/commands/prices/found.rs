//! Prices of the found tokens (N09, ADR 0098): DefiLlama names a token by its chain and its contract, mint, master
//! or coin type (`solana:<mint>`, `sui:0x…::m::T`), so every found token of a priced network is asked as such. A
//! token DefiLlama does not know has no price and adds nothing to the sums. Coin lists are cut so a request stays
//! within the sidecar's limits (100 coins, 3500 characters).

use super::PricedAsset;
use super::networks::defillama_chains;
use crate::db::{Database, DbError, FoundTokens};

/// The most coins in one question (the sidecar takes at most 100).
const MAX_COINS: usize = 100;
/// The longest list in one question, commas included (the sidecar's `MAX_LIST_CHARS`).
const MAX_LIST_CHARS: usize = 3500;

/// Every found token of a priced network as a priced pair named by itself.
pub fn found_priced(database: &Database) -> Result<Vec<PricedAsset>, DbError> {
    let store = FoundTokens::new(database.clone());
    let mut priced = Vec::new();
    let with_tokens = |n: &str| n.starts_with("evm:") || ["solana", "ton", "sui"].contains(&n);
    for (network, chain) in defillama_chains().filter(|(n, _)| with_tokens(n)) {
        let mut tokens: Vec<String> = store.meta(network)?.into_keys().collect();
        tokens.sort();
        priced.extend(tokens.into_iter().map(|token| PricedAsset {
            chain_key: network.to_owned(),
            coin: format!("{chain}:{token}"),
            asset: token,
        }));
    }
    Ok(priced)
}

/// The coins in order, cut into lists of at most `MAX_COINS` and `MAX_LIST_CHARS`.
pub fn batches(coins: &[String]) -> Vec<Vec<String>> {
    let mut cut: Vec<Vec<String>> = Vec::new();
    let mut length = 0;
    for coin in coins {
        let full = cut
            .last()
            .is_none_or(|last| last.len() >= MAX_COINS || length + 1 + coin.len() > MAX_LIST_CHARS);
        if full {
            cut.push(Vec::new());
            length = coin.len();
        } else {
            length += 1 + coin.len();
        }
        if let Some(last) = cut.last_mut() {
            last.push(coin.clone());
        }
    }
    cut
}
