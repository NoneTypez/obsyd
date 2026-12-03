//! What the wallet panel shows of a wallet's tokens (N09, ADR 0098): the rows `WalletDetail` reads (hidden spam
//! left out) with the symbol the core keeps for a found token.

use obsyd_core::db::{Database, FoundTokens, WalletDetail};

/// Each shown asset with its value in USD (digits and scale) and, for a found token, its kept symbol.
pub fn shown(db: &Database, wallet: &str) -> Vec<(String, Option<String>, bool)> {
    let held = WalletDetail::new(db.clone()).assets(wallet).expect("reads");
    let store = FoundTokens::new(db.clone());
    let mut rows: Vec<_> = held
        .into_iter()
        .map(|h| {
            let meta = store.meta(&h.chain_key).expect("reads");
            let symbol = meta.get(&h.asset).and_then(|m| m.symbol.clone());
            (h.asset, symbol, h.usd.is_some())
        })
        .collect();
    rows.sort();
    rows
}
