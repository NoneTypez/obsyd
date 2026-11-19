//! A price fetch and the valuation that follows a balance refresh (D01, ADR 0039).

use super::{PRICE_API, PriceNode, Quote, priced_assets};
use crate::db::decimal::{basis_points_of_percent, parse_decimal_text};
use crate::db::{Database, DbError, Portfolio, PriceUpdate, Prices};

/// The most coins in one question (the sidecar takes at most 100).
const CHUNK: usize = 100;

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

/// Asks the price of every priced asset and stores what came back in one write. `Ok(false)` when the source did
/// not answer or answered a price that is not a plain positive number: nothing is written, the last prices stay.
/// Each coin is asked once: an asset listed under several networks has the coin of its first listing.
pub fn refresh_prices(prices: &Prices, node: &dyn PriceNode, now: &str) -> Result<bool, DbError> {
    let assets = priced_assets();
    let mut coins: Vec<String> = Vec::new();
    for asset in assets {
        if !coins.contains(&asset.coin) {
            coins.push(asset.coin.clone());
        }
    }
    let mut updates: Vec<PriceUpdate> = Vec::new();
    for chunk in coins.chunks(CHUNK) {
        let Ok(quotes) = node.prices(PRICE_API, chunk) else {
            return Ok(false);
        };
        for (coin, quote) in &quotes {
            let Some(asset) = assets.iter().find(|a| &a.coin == coin) else {
                continue;
            };
            let Some(update) = update(&asset.asset, quote) else {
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

/// Values every balance with the stored prices and writes a snapshot as of `now` (none when nothing is valued).
/// Returns the snapshot rows written.
pub fn value_portfolio(database: &Database, now: &str) -> Result<usize, DbError> {
    let pairs: Vec<(String, String)> = priced_assets()
        .iter()
        .map(|a| (a.chain_key.clone(), a.asset.clone()))
        .collect();
    let portfolio = Portfolio::new(database.clone());
    portfolio.revalue(&pairs)?;
    portfolio.write_snapshot(now)
}
