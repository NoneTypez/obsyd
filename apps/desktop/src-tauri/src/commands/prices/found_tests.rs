//! Prices of the found tokens (N09, ADR 0098): each is asked of DefiLlama as `chain:token`, the coin lists are cut
//! so the request stays short, a price values the found token's balance, and the symbol DefiLlama gives fills a
//! symbol the chain did not.

use super::found::{batches, found_priced};
use super::refresh::refresh_prices_with;
use super::tests::FakePrices;
use crate::db::test_support::memory_database;
use crate::db::{FoundTokens, Prices, TokenMeta};

const T1: &str = "2026-11-20T10:00:00Z";
const MINT: &str = "2RK6hqsYyvWyVTa92Qsxkykapsqqfy3zjEz2FMs3SP95";

fn meta(chain: &str, token: &str, symbol: Option<&str>) -> TokenMeta {
    TokenMeta {
        chain_key: chain.to_owned(),
        token: token.to_owned(),
        symbol: symbol.map(str::to_owned),
        decimals: 6,
        program: None,
    }
}

#[test]
fn a_found_token_is_priced_as_its_chain_and_token() {
    let database = memory_database();
    let store = FoundTokens::new(database.clone());
    store
        .put_meta(&[meta("solana", MINT, None)], T1)
        .expect("puts");
    store
        .put_meta(&[meta("bitcoin", "NOT-A-TOKEN", None)], T1)
        .expect("puts");
    let priced = found_priced(&database).expect("reads");
    assert_eq!(priced.len(), 1, "a network without tokens prices none");
    assert_eq!(priced[0].chain_key, "solana");
    assert_eq!(priced[0].asset, MINT);
    assert_eq!(priced[0].coin, format!("solana:{MINT}"));
}

#[test]
fn coin_lists_stay_under_a_hundred_coins_and_the_request_length() {
    let long: Vec<String> = (0..120)
        .map(|n| format!("sui:0x{n:064x}::coin::COIN"))
        .collect();
    let cut = batches(&long);
    assert!(
        cut.iter()
            .all(|b| b.len() <= 100 && b.join(",").len() <= 3500)
    );
    assert_eq!(cut.concat(), long, "every coin once, in order");
    let short: Vec<String> = (0..150).map(|n| format!("c:{n}")).collect();
    assert_eq!(
        batches(&short).iter().map(Vec::len).collect::<Vec<_>>(),
        [100, 50]
    );
}

#[test]
fn a_found_token_gets_its_price_and_a_missing_symbol_from_the_source() {
    let database = memory_database();
    let store = FoundTokens::new(database.clone());
    store
        .put_meta(&[meta("solana", MINT, None)], T1)
        .expect("puts");
    let found = found_priced(&database).expect("reads");
    let node = FakePrices::new().with(&format!("solana:{MINT}"), "0.5", Some("FICT"));
    let prices = Prices::new(database.clone());
    let answered = refresh_prices_with(&prices, &found, &node, T1).expect("stores");
    assert!(answered.ok);
    assert_eq!(
        answered.symbols,
        [("solana".to_owned(), MINT.to_owned(), "FICT".to_owned())]
    );
    let stored = prices.all().expect("reads");
    assert!(
        stored
            .iter()
            .any(|p| p.asset == MINT && p.usd_raw == "5" && p.usd_decimals == 1)
    );
}
