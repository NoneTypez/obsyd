//! Exchange assets with a price (E04, ADR 0062): one asset has one price, so a symbol a network prices takes that
//! network's coin and only other symbols name their own.

use std::collections::HashSet;

use super::{exchange_priced, priced_assets};

#[test]
fn a_symbol_a_network_prices_takes_its_coin_and_the_others_name_their_own() {
    let network = |symbol: &str| priced_assets().iter().find(|a| a.asset == symbol);
    for priced in exchange_priced() {
        assert_eq!(priced.symbol, priced.symbol.to_ascii_uppercase());
        if let Some(listed) = network(&priced.symbol) {
            assert_eq!(priced.coin, listed.coin, "{}", priced.symbol);
        }
    }
    let coin = |symbol: &str| {
        exchange_priced()
            .iter()
            .find(|a| a.symbol == symbol)
            .map(|a| a.coin.as_str())
    };
    assert_eq!(coin("BTC"), Some("coingecko:bitcoin"));
    assert_eq!(
        coin("USDC"),
        Some("ethereum:0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48")
    );
    assert_eq!(coin("TIA"), Some("coingecko:celestia"));
    assert_eq!(coin("NOPE"), None);
}

#[test]
fn every_symbol_is_listed_once() {
    let symbols: HashSet<&str> = exchange_priced()
        .iter()
        .map(|a| a.symbol.as_str())
        .collect();
    assert_eq!(symbols.len(), exchange_priced().len());
    assert!(exchange_priced().len() >= 30);
}

/// Answers every asked coin with the price 2; records what it was asked.
struct EveryCoin(std::cell::RefCell<Vec<String>>);

impl super::PriceNode for EveryCoin {
    fn prices(
        &self,
        _: &str,
        coins: &[String],
    ) -> Result<Vec<(String, super::Quote)>, crate::commands::NodeError> {
        self.0.borrow_mut().extend(coins.iter().cloned());
        Ok(coins
            .iter()
            .map(|coin| {
                let quote = super::Quote {
                    price: "2".to_owned(),
                    ..super::Quote::default()
                };
                (coin.clone(), quote)
            })
            .collect())
    }
}

#[test]
fn a_price_fetch_asks_each_exchange_coin_once_and_stores_it_under_its_symbol() {
    let database = crate::db::test_support::memory_database();
    let prices = crate::db::Prices::new(database);
    let node = EveryCoin(std::cell::RefCell::new(Vec::new()));
    assert_eq!(
        super::refresh_prices(&prices, &node, "2026-11-22T10:00:00Z"),
        Ok(true)
    );
    let asked = node.0.borrow();
    let once = |coin: &str| asked.iter().filter(|c| c.as_str() == coin).count();
    assert_eq!(once("coingecko:celestia"), 1);
    assert_eq!(once("coingecko:bitcoin"), 1);
    let stored: Vec<String> = prices
        .all()
        .expect("reads")
        .into_iter()
        .map(|p| p.asset)
        .collect();
    assert!(stored.contains(&"TIA".to_owned()));
    assert!(stored.contains(&"BTC".to_owned()));
}
