//! Prices (D01, ADR 0039): which assets have a price and under which DefiLlama coin, the exact text of a price
//! and its change stored as digits and basis points, and a failed or malformed answer that keeps the last prices.

use crate::commands::test_cells::{Cell, RefCell};

use super::{PRICE_API, PriceNode, Quote, priced_assets, refresh_prices};
use crate::commands::NodeError;
use crate::db::test_support::memory_database;
use crate::db::{Price, PriceUpdate, Prices};

const T1: &str = "2026-11-19T10:00:00Z";
const T2: &str = "2026-11-19T11:00:00Z";
const ETH: &str = "coingecko:ethereum";
const USDC: &str = "ethereum:0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";

/// Answers ETH and USDC with the given texts; every other coin is unknown to it.
pub struct FakePrices {
    pub down: Cell,
    pub eth: RefCell<(String, Option<String>)>,
    /// The confidence and the time of the ETH price.
    pub eth_quality: RefCell<(Option<String>, Option<u64>)>,
    pub asked: RefCell<Vec<(String, Vec<String>)>>,
    /// More coins it knows: (coin, price, symbol) (N09).
    pub extra: RefCell<Vec<(String, String, Option<String>)>>,
}

impl FakePrices {
    pub fn new() -> Self {
        Self {
            down: Cell::new(false),
            eth: RefCell::new((
                "1806.21098".to_owned(),
                Some("0.6566448210687557".to_owned()),
            )),
            eth_quality: RefCell::new((None, None)),
            asked: RefCell::new(Vec::new()),
            extra: RefCell::new(Vec::new()),
        }
    }

    /// The quotes of the more coins it knows, of those asked.
    fn extra_quotes(&self, coins: &[String]) -> Vec<(String, Quote)> {
        let extra = self.extra.borrow().clone().into_iter();
        extra
            .filter(|(coin, ..)| coins.contains(coin))
            .map(|(coin, price, symbol)| {
                let quote = Quote {
                    price,
                    symbol,
                    ..Quote::default()
                };
                (coin, quote)
            })
            .collect()
    }

    /// Also answers `coin` at `price`, naming it `symbol`.
    pub fn with(self, coin: &str, price: &str, symbol: Option<&str>) -> Self {
        let entry = (coin.to_owned(), price.to_owned(), symbol.map(str::to_owned));
        self.extra.borrow_mut().push(entry);
        self
    }
}

impl PriceNode for FakePrices {
    fn prices(&self, api_url: &str, coins: &[String]) -> Result<Vec<(String, Quote)>, NodeError> {
        self.asked
            .borrow_mut()
            .push((api_url.to_owned(), coins.to_vec()));
        if self.down.get() {
            return Err(NodeError::Network);
        }
        let (price, change) = self.eth.borrow().clone();
        let quotes = [
            (ETH, price, change),
            (
                USDC,
                "0.9998889110000001".to_owned(),
                Some("-0.005".to_owned()),
            ),
        ];
        let (confidence, timestamp) = self.eth_quality.borrow().clone();
        let extra = self.extra_quotes(coins);
        Ok(quotes
            .into_iter()
            .filter(|(coin, ..)| coins.iter().any(|c| c == coin))
            .map(|(coin, price, change_24h)| {
                let quote = Quote {
                    price,
                    change_24h,
                    ..Quote::default()
                };
                let quote = if coin == ETH {
                    Quote {
                        confidence: confidence.clone(),
                        timestamp,
                        ..quote
                    }
                } else {
                    quote
                };
                (coin.to_owned(), quote)
            })
            .chain(extra)
            .collect())
    }
}

fn stored(prices: &Prices) -> Vec<(String, String, u32, Option<i64>, String)> {
    prices
        .all()
        .expect("reads")
        .into_iter()
        .map(|p: Price| {
            (
                p.asset,
                p.usd_raw,
                p.usd_decimals,
                p.change_24h_bp,
                p.fetched_at,
            )
        })
        .collect()
}

#[test]
fn ethereum_prices_its_coin_and_listed_tokens_first() {
    let assets = priced_assets();
    assert_eq!(
        assets.len(),
        51,
        "every (network, asset) pair, Bitcoin, Solana, TON, the Cosmos Hub and Sui last"
    );
    assert_eq!(
        (
            assets[0].chain_key.as_str(),
            assets[0].asset.as_str(),
            assets[0].coin.as_str()
        ),
        ("evm:1", "ETH", ETH)
    );
    assert_eq!(
        (assets[1].asset.as_str(), assets[1].coin.as_str()),
        ("USDC", USDC)
    );
    assert!(assets[..11].iter().all(|a| a.chain_key == "evm:1"));
    assert_eq!(PRICE_API, "https://coins.llama.fi");
}

#[test]
fn a_fetch_stores_each_price_exactly_with_its_change_in_basis_points() {
    let prices = Prices::new(memory_database());
    let node = FakePrices::new();
    assert_eq!(refresh_prices(&prices, &node, T1), Ok(true));
    assert_eq!(
        stored(&prices),
        [
            (
                "ETH".to_owned(),
                "180621098".to_owned(),
                5,
                Some(66),
                T1.to_owned()
            ),
            (
                "USDC".to_owned(),
                "9998889110000001".to_owned(),
                16,
                Some(-1),
                T1.to_owned()
            ),
        ]
    );
    let asked = node.asked.borrow();
    assert_eq!(asked.len(), 1, "one question for every coin");
    assert_eq!(asked[0].0, PRICE_API);
    assert_eq!(
        asked[0].1.len(),
        44,
        "each coin once, whatever networks hold it, and the 20 coins of exchange symbols (E04)"
    );
}

#[test]
fn a_failed_or_malformed_answer_keeps_the_last_prices() {
    let prices = Prices::new(memory_database());
    let node = FakePrices::new();
    refresh_prices(&prices, &node, T1).expect("stores");
    let before = stored(&prices);
    node.down.set(true);
    assert_eq!(refresh_prices(&prices, &node, T2), Ok(false));
    assert_eq!(stored(&prices), before);
    node.down.set(false);
    for bad in ["-1", "NaN", "1e999", ""] {
        *node.eth.borrow_mut() = (bad.to_owned(), None);
        assert_eq!(refresh_prices(&prices, &node, T2), Ok(false), "{bad:?}");
        assert_eq!(stored(&prices), before, "one bad price refuses the answer");
    }
}

#[test]
fn an_unreadable_change_is_no_change_and_the_price_is_still_stored() {
    let prices = Prices::new(memory_database());
    let node = FakePrices::new();
    *node.eth.borrow_mut() = ("2000".to_owned(), Some("1e30".to_owned()));
    assert_eq!(refresh_prices(&prices, &node, T1), Ok(true));
    assert_eq!(stored(&prices)[0].1, "2000");
    assert_eq!(stored(&prices)[0].3, None);
}

#[test]
fn a_coin_the_source_does_not_know_keeps_its_last_price() {
    let prices = Prices::new(memory_database());
    let link = PriceUpdate {
        asset: "LINK".to_owned(),
        usd_raw: "15".to_owned(),
        usd_decimals: 0,
        change_24h_bp: None,
    };
    prices.write(&[link], T1).expect("writes");
    refresh_prices(&prices, &FakePrices::new(), T2).expect("stores");
    let all = stored(&prices);
    assert_eq!(all.len(), 3);
    assert_eq!((all[1].0.as_str(), all[1].4.as_str()), ("LINK", T1));
}

/// Q52 (ADR 0040): a price the source doubts (confidence below 0.9) or one older than a day is not taken; the asset
/// keeps its last price, the other prices of the answer are stored and the source counts as answered.
#[test]
fn a_doubtful_or_day_old_price_is_not_taken_and_the_last_one_stays() {
    let prices = Prices::new(memory_database());
    let node = FakePrices::new();
    refresh_prices(&prices, &node, T1).expect("stores");
    let eth_at_t1 = stored(&prices)[0].clone();
    *node.eth.borrow_mut() = ("2000".to_owned(), None);
    for (confidence, timestamp) in [
        (Some("0.5"), None),
        (Some("0.8999"), Some(1_795_086_000)),
        (None, Some(1_794_999_599)),
    ] {
        *node.eth_quality.borrow_mut() = (confidence.map(str::to_owned), timestamp);
        assert_eq!(refresh_prices(&prices, &node, T2), Ok(true));
        let all = stored(&prices);
        assert_eq!(all[0], eth_at_t1, "{confidence:?} {timestamp:?}");
        assert_eq!(all[1].4, T2, "USDC is still taken");
    }
    for (confidence, timestamp) in [
        (Some("0.9"), Some(1_794_999_600)),
        (Some("1"), Some(1_795_090_000)),
        (Some("9e-1"), None),
    ] {
        *node.eth_quality.borrow_mut() = (confidence.map(str::to_owned), timestamp);
        let old_eth = PriceUpdate {
            asset: "ETH".to_owned(),
            usd_raw: "1".to_owned(),
            usd_decimals: 0,
            change_24h_bp: None,
        };
        prices.write(&[old_eth], T1).expect("writes");
        assert_eq!(refresh_prices(&prices, &node, T2), Ok(true));
        assert_eq!(
            (stored(&prices)[0].1.as_str(), stored(&prices)[0].4.as_str()),
            ("2000", T2),
            "{confidence:?} {timestamp:?}"
        );
    }
}
