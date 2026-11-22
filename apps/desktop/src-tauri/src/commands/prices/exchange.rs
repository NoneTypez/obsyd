//! Exchange assets with a USD price (E04, ADR 0062): data in `exchange_assets.json`. A symbol a network already prices
//! takes the coin of that network's listing (one asset, one price, ADR 0040); another names its DefiLlama coin. The
//! price is stored under the symbol, the name `exchange_balances.asset` has.

use std::sync::LazyLock;

use serde::Deserialize;

use super::priced_assets;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExchangePriced {
    /// The exchange's symbol in capitals, the name of the price.
    pub symbol: String,
    pub coin: String,
}

#[derive(Deserialize)]
struct Asset {
    symbol: String,
    coin: Option<String>,
}

#[derive(Deserialize)]
struct File {
    assets: Vec<Asset>,
}

static PRICED: LazyLock<Vec<ExchangePriced>> = LazyLock::new(|| {
    let file: Option<File> = serde_json::from_str(include_str!("exchange_assets.json")).ok();
    let assets = file.map(|f| f.assets).unwrap_or_default();
    assets
        .into_iter()
        .filter_map(|asset| {
            let listed = priced_assets()
                .iter()
                .find(|a| a.asset == asset.symbol)
                .map(|a| a.coin.clone());
            Some(ExchangePriced {
                coin: listed.or(asset.coin)?,
                symbol: asset.symbol,
            })
        })
        .collect()
});

/// Every priced exchange symbol with its coin.
pub fn exchange_priced() -> &'static [ExchangePriced] {
    &PRICED
}

/// The symbols whose stored price values an exchange balance.
pub fn exchange_symbols() -> Vec<String> {
    PRICED.iter().map(|a| a.symbol.clone()).collect()
}
