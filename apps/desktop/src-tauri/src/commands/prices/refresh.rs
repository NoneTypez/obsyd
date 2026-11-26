//! A price fetch and the valuation that follows a balance refresh (D01, ADR 0039).

use super::{PRICE_API, PriceNode, Quote, exchange_priced, exchange_symbols, priced_assets};
use crate::commands::iso_utc;
use crate::db::decimal::{basis_points_of_percent, parse_decimal_text};
use crate::db::{
    Database, DbError, ExchangeBalances, Portfolio, PriceUpdate, Prices, Transactions,
};

/// The most coins in one question (the sidecar takes at most 100).
const CHUNK: usize = 100;
/// The oldest price taken, in seconds before the refresh (Q52, ADR 0040).
const MAX_PRICE_AGE: u64 = 86_400;

/// Whether `digits × 10^-scale` is at least 0.9: `digits × 10 ≥ 9 × 10^scale`, compared as whole numbers in text.
fn at_least_nine_tenths(digits: &str, scale: u32) -> bool {
    let left = format!("{digits}0");
    let left = left.trim_start_matches('0');
    let right = format!("9{}", "0".repeat(scale as usize));
    (left.len(), left) >= (right.len(), right.as_str())
}

/// Q52 (ADR 0040): a price the source doubts (confidence below 0.9) or one older than a day is not taken. A
/// confidence or a time the source left out does not refuse the price.
fn trusted(quote: &Quote, now: &str) -> bool {
    let confident = quote.confidence.as_deref().is_none_or(|text| {
        parse_decimal_text(text).is_some_and(|(digits, scale)| at_least_nine_tenths(&digits, scale))
    });
    let fresh = quote.timestamp.is_none_or(|seconds| {
        seconds
            .checked_add(MAX_PRICE_AGE)
            .and_then(|s| s.checked_mul(1000))
            .is_some_and(|ms| iso_utc(ms).as_str() >= now)
    });
    confident && fresh
}

fn update(asset: &str, quote: &Quote) -> Option<PriceUpdate> {
    let (usd_raw, usd_decimals) = parse_decimal_text(&quote.price)?;
    Some(PriceUpdate {
        asset: asset.to_owned(),
        usd_raw,
        usd_decimals,
        change_24h_bp: quote
            .change_24h
            .as_deref()
            .and_then(basis_points_of_percent),
    })
}

/// Every priced asset as (name of the price, coin): the networks' assets, then the exchange symbols they do not
/// price (E04, ADR 0062).
fn asked_assets() -> Vec<(String, String)> {
    let mut assets: Vec<(String, String)> = priced_assets()
        .iter()
        .map(|a| (a.asset.clone(), a.coin.clone()))
        .collect();
    for priced in exchange_priced() {
        if !assets.iter().any(|(name, _)| name == &priced.symbol) {
            assets.push((priced.symbol.clone(), priced.coin.clone()));
        }
    }
    assets
}

/// Asks the price of every priced asset and stores what came back in one write. `Ok(false)` when the source did
/// not answer or answered a price that is not a plain positive number: nothing is written, the last prices stay.
/// Each coin is asked once: an asset listed under several networks has the coin of its first listing.
pub fn refresh_prices(prices: &Prices, node: &dyn PriceNode, now: &str) -> Result<bool, DbError> {
    let assets = asked_assets();
    let mut coins: Vec<String> = Vec::new();
    for (_, coin) in &assets {
        if !coins.contains(coin) {
            coins.push(coin.clone());
        }
    }
    let mut updates: Vec<PriceUpdate> = Vec::new();
    for chunk in coins.chunks(CHUNK) {
        let Ok(quotes) = node.prices(PRICE_API, chunk) else {
            return Ok(false);
        };
        for (coin, quote) in &quotes {
            let Some((asset, _)) = assets.iter().find(|(_, c)| c == coin) else {
                continue;
            };
            if !trusted(quote, now) {
                continue;
            }
            let Some(update) = update(asset, quote) else {
                return Ok(false);
            };
            if !updates.iter().any(|u| u.asset == update.asset) {
                updates.push(update);
            }
        }
    }
    prices.write(&updates, now)?;
    Ok(true)
}

/// Values every balance with the stored prices and writes a snapshot as of `now` (none when nothing is valued), then
/// values the exchange balances (E04; they are not in the snapshot, Q77). Returns the snapshot rows written.
pub fn value_portfolio(database: &Database, now: &str) -> Result<usize, DbError> {
    let pairs: Vec<(String, String)> = priced_assets()
        .iter()
        .map(|a| (a.chain_key.clone(), a.asset.clone()))
        .collect();
    let portfolio = Portfolio::new(database.clone());
    portfolio.revalue(&pairs)?;
    let written = portfolio.write_snapshot(now)?;
    ExchangeBalances::new(database.clone()).revalue(&exchange_symbols())?;
    value_transactions(database, now)?;
    Ok(written)
}

/// Values the transactions still without a value (J03, migration 0012) with the stored prices of the last day: the
/// amount by its (network, asset) pair, the fee by the network's coin (the first listing of each network). A row
/// keeps the value it gets first. Returns how many rows got a value.
pub fn value_transactions(database: &Database, now: &str) -> Result<usize, DbError> {
    let priced = priced_assets();
    let pairs: Vec<(String, String)> = priced
        .iter()
        .map(|a| (a.chain_key.clone(), a.asset.clone()))
        .collect();
    let mut natives: Vec<(String, String)> = Vec::new();
    for asset in priced {
        if !natives.iter().any(|(chain, _)| *chain == asset.chain_key) {
            natives.push((asset.chain_key.clone(), asset.asset.clone()));
        }
    }
    Transactions::new(database.clone()).value_new(&pairs, &natives, now)
}
