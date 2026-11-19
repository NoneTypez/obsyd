//! Which (network, asset) pairs have a price, and the DefiLlama coin of each (D01, ADR 0039): the native coin of a
//! listed network and every token of its list (`chain:contract`). Data in `networks.json`.

use std::sync::LazyLock;

use serde::Deserialize;

use crate::commands::evm_data::tokens_of;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PricedAsset {
    pub chain_key: String,
    /// The asset as `balances` and `prices` name it.
    pub asset: String,
    /// The DefiLlama coin id: `coingecko:ethereum`, `ethereum:0x…`.
    pub coin: String,
}

#[derive(Deserialize)]
struct Network {
    network: String,
    chain: String,
    symbol: String,
    native: String,
}

#[derive(Deserialize)]
struct File {
    networks: Vec<Network>,
}

static PRICED: LazyLock<Vec<PricedAsset>> = LazyLock::new(|| {
    let file: Option<File> = serde_json::from_str(include_str!("networks.json")).ok();
    let networks = file.map(|f| f.networks).unwrap_or_default();
    networks.iter().flat_map(assets_of).collect()
});

fn assets_of(network: &Network) -> Vec<PricedAsset> {
    let priced = |asset: &str, coin: String| PricedAsset {
        chain_key: network.network.clone(),
        asset: asset.to_owned(),
        coin,
    };
    let tokens = tokens_of(&network.network)
        .iter()
        .map(|t| priced(&t.symbol, format!("{}:{}", network.chain, t.address)));
    std::iter::once(priced(&network.symbol, network.native.clone()))
        .chain(tokens)
        .collect()
}

/// Every priced pair: per network its native coin first, then its tokens in list order.
pub fn priced_assets() -> &'static [PricedAsset] {
    &PRICED
}
