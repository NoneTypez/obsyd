//! The data sources of the networks (X02, ADR 0037): the public default of each network the core can ask, an
//! own RPC from `chain_sources` instead of it, and the own EVM networks.

use crate::db::{Balances, ChainSources, Database, EvmChains};
use crate::signer::evm::CHAIN_KEY;

/// A public source that works without any setup.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DefaultSource {
    pub name: &'static str,
    pub chain_key: &'static str,
    pub chain_id: u64,
    pub rpc_url: &'static str,
    pub symbol: &'static str,
    /// A Blockscout explorer without a key (N02, ADR 0038), for the history.
    pub history_url: Option<&'static str>,
}

/// The defaults: the networks whose node the core can ask (N01: EVM). Other networks join with N03–N07.
/// The address is a public node without a key or sign-up (variant A of the X02 plan).
pub const DEFAULT_SOURCES: &[DefaultSource] = &[DefaultSource {
    name: "Ethereum",
    chain_key: CHAIN_KEY,
    chain_id: 1,
    rpc_url: "https://ethereum-rpc.publicnode.com",
    symbol: "ETH",
    history_url: Some("https://eth.blockscout.com"),
}];

/// One source to ask: its proper name, the chain id it must report and where.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Source {
    pub name: String,
    pub chain_id: u64,
    pub rpc_url: String,
    /// The native coin.
    pub symbol: String,
    /// The explorer whose API gives the history (N02), if the network has one the core knows.
    pub history_url: Option<String>,
    /// The time of the latest stored balance of this network (N02): the last data after a restart.
    pub last_data: Option<String>,
}

impl Source {
    /// The network key of balances and history: `evm:<chain id>`.
    pub fn network_key(&self) -> String {
        network_key(self.chain_id)
    }
}

/// The network key of an EVM chain in `balances` and `transactions` (N02, ADR 0038).
pub fn network_key(chain_id: u64) -> String {
    format!("evm:{chain_id}")
}

/// The sources of this moment; the database is there only while the vault is open.
/// A database that cannot be read counts as no settings: the public sources stay.
pub fn resolve_sources(database: Option<&Database>) -> Vec<Source> {
    let own = |chain_key: &str| {
        database.and_then(|db| {
            ChainSources::new(db.clone())
                .for_chain(chain_key)
                .ok()
                .flatten()
        })
    };
    let mut sources: Vec<Source> = DEFAULT_SOURCES
        .iter()
        .map(|default| Source {
            name: default.name.to_owned(),
            chain_id: default.chain_id,
            rpc_url: own(default.chain_key).unwrap_or_else(|| default.rpc_url.to_owned()),
            symbol: default.symbol.to_owned(),
            history_url: default.history_url.map(str::to_owned),
            last_data: None,
        })
        .collect();
    if let Some(Ok(chains)) = database.map(|db| EvmChains::new(db.clone()).list()) {
        sources.extend(chains.into_iter().map(|chain| Source {
            name: chain.label,
            chain_id: chain.chain_id,
            rpc_url: chain.rpc_url,
            symbol: chain.symbol,
            history_url: None,
            last_data: None,
        }));
    }
    if let Some(db) = database {
        let balances = Balances::new(db.clone());
        for source in &mut sources {
            source.last_data = balances
                .latest_fetched_at(&source.network_key())
                .ok()
                .flatten();
        }
    }
    sources
}
