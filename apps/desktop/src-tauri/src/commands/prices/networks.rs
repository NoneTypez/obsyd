//! Which (network, asset) pairs have a price, and the DefiLlama coin of each (D01, ADR 0039): the native coin of a
//! listed network and every token of its list (`chain:contract`). Data in `networks.json`. One asset has one price
//! (`prices.asset` is unique): every pair of an asset takes the coin of its first listing (N08, ADR 0040).

use std::sync::LazyLock;

use serde::Deserialize;

use crate::commands::evm_data::tokens_of;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PricedAsset {
    pub chain_key: String,
    /// The asset as `balances` and `prices` name it.
    pub asset: String,
    /// The DefiLlama coin its price comes from: `coingecko:ethereum`, `ethereum:0x…` — the first listing of the
    /// asset, so USDC on Base has the coin of Ethereum USDC.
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

static NETWORKS: LazyLock<Vec<Network>> = LazyLock::new(|| {
    let file: Option<File> = serde_json::from_str(include_str!("networks.json")).ok();
    file.map(|f| f.networks).unwrap_or_default()
});

/// Each priced network and its DefiLlama chain, in the order of the file (N09: found tokens are priced on them).
pub fn defillama_chains() -> impl Iterator<Item = (&'static str, &'static str)> {
    NETWORKS
        .iter()
        .map(|n| (n.network.as_str(), n.chain.as_str()))
}

static PRICED: LazyLock<Vec<PricedAsset>> = LazyLock::new(|| {
    let networks = &*NETWORKS;
    let listed: Vec<PricedAsset> = networks.iter().flat_map(assets_of).collect();
    listed
        .iter()
        .map(|pair| PricedAsset {
            coin: listed
                .iter()
                .find(|first| first.asset == pair.asset)
                .map_or_else(|| pair.coin.clone(), |first| first.coin.clone()),
            ..pair.clone()
        })
        .collect()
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
