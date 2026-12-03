//! USD prices (D01, ADR 0039): asked of the DefiLlama coins API without a key through the sidecar, stored in
//! `prices` with their time; balances are valued exactly with the stored prices, so without a network the last
//! prices keep valuing them.

mod exchange;
mod found;
mod networks;
mod node;
mod refresh;

pub use exchange::{exchange_priced, exchange_symbols};
pub use found::found_priced;
pub use networks::{PricedAsset, priced_assets};
pub use refresh::{refresh_prices, refresh_prices_with, value_portfolio, value_transactions};

use crate::commands::NodeError;

/// The price source: DefiLlama coins API, no key.
pub const PRICE_API: &str = "https://coins.llama.fi";
/// Its name in a refresh report when it did not answer.
pub const PRICE_SOURCE: &str = "DefiLlama";

/// A price as the source wrote it: the text of a JSON number (`1806.21098`, `1.25e-7`), and the 24-hour change in
/// percent, also as text. The confidence of the source (text, 0 to 1) and the time of the price (seconds since
/// 1970) when the source gives them (Q52, ADR 0040).
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct Quote {
    pub price: String,
    pub change_24h: Option<String>,
    pub confidence: Option<String>,
    pub timestamp: Option<u64>,
    /// The symbol the source gives the coin (N09: fills a found token's missing symbol).
    pub symbol: Option<String>,
}

pub trait PriceNode {
    /// The quotes of the asked coins that the source knows; a coin it does not know is missing.
    fn prices(&self, api_url: &str, coins: &[String]) -> Result<Vec<(String, Quote)>, NodeError>;
}

#[cfg(test)]
mod exchange_tests;
#[cfg(test)]
mod found_tests;
#[cfg(test)]
mod networks_tests;
#[cfg(test)]
mod node_tests;
#[cfg(test)]
pub(crate) mod tests;
