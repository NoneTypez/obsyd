//! The ERC-20 tokens read for every EVM wallet, by network key (N02, ADR 0038): data in `tokens.json`.

use std::collections::HashMap;
use std::sync::LazyLock;

use serde::Deserialize;
use serde_json::Value;

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Token {
    pub symbol: String,
    /// The contract, in EIP-55.
    pub address: String,
    pub decimals: u32,
}

static LISTS: LazyLock<HashMap<String, Vec<Token>>> = LazyLock::new(|| {
    let file: HashMap<String, Value> =
        serde_json::from_str(include_str!("tokens.json")).unwrap_or_default();
    file.into_iter()
        .filter_map(|(key, list)| Some((key, serde_json::from_value(list).ok()?)))
        .collect()
});

/// The tokens of a network; none for a network without a list (own networks read their coin only).
pub fn tokens_of(network_key: &str) -> &'static [Token] {
    LISTS.get(network_key).map_or(&[], Vec::as_slice)
}
