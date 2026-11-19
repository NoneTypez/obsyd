//! The data sources of the networks (X02, ADR 0037): the public default of each network the core can ask, an
//! own RPC from `chain_sources` instead of it, and the own EVM networks.

use crate::db::{Balances, ChainSources, Database, EvmChains};

/// A public source that works without any setup.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DefaultSource {
    pub name: &'static str,
    pub chain_id: u64,
    pub rpc_url: &'static str,
    pub symbol: &'static str,
    /// A Blockscout explorer without a key (N02, ADR 0038), for the history.
    pub history_url: Option<&'static str>,
}

const fn evm(
    name: &'static str,
    chain_id: u64,
    rpc_url: &'static str,
    symbol: &'static str,
    history_url: Option<&'static str>,
) -> DefaultSource {
    DefaultSource {
        name,
        chain_id,
        rpc_url,
        symbol,
        history_url,
    }
}

/// The defaults: the EVM networks of the reference, in its order (N08, ADR 0040). Every node is a public one
/// without a key or sign-up (publicnode, chain id and Multicall3 checked 2026-11-19). An explorer only where a
/// keyless Blockscout answers: the Arbitrum and Base ones sit behind a browser check, BSC has none (Q53).
pub const DEFAULT_SOURCES: &[DefaultSource] = &[
    evm(
        "Ethereum",
        1,
        "https://ethereum-rpc.publicnode.com",
        "ETH",
        Some("https://eth.blockscout.com"),
    ),
    evm("BSC", 56, "https://bsc-rpc.publicnode.com", "BNB", None),
    evm(
        "Arbitrum",
        42_161,
        "https://arbitrum-one-rpc.publicnode.com",
        "ETH",
        None,
    ),
    evm(
        "Optimism",
        10,
        "https://optimism-rpc.publicnode.com",
        "ETH",
        Some("https://explorer.optimism.io"),
    ),
    evm("Base", 8453, "https://base-rpc.publicnode.com", "ETH", None),
];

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
/// A database that cannot be read counts as no settings: the public sources stay. A default network takes the
/// own RPC stored under its network key, else the RPC of an own network with its chain id, else its public node;
/// such an own network is not a second source (two sources would write one network key).
pub fn resolve_sources(database: Option<&Database>) -> Vec<Source> {
    let own_rpc = |chain_id: u64| {
        database.and_then(|db| {
            ChainSources::new(db.clone())
                .for_chain(&network_key(chain_id))
                .ok()
                .flatten()
        })
    };
    let own_networks = database
        .and_then(|db| EvmChains::new(db.clone()).list().ok())
        .unwrap_or_default();
    let (lending, others): (Vec<_>, Vec<_>) = own_networks.into_iter().partition(|chain| {
        DEFAULT_SOURCES
            .iter()
            .any(|default| default.chain_id == chain.chain_id)
    });
    let lent = |chain_id: u64| {
        lending
            .iter()
            .find(|chain| chain.chain_id == chain_id)
            .map(|chain| chain.rpc_url.clone())
    };
    let mut sources: Vec<Source> = DEFAULT_SOURCES
        .iter()
        .map(|default| Source {
            name: default.name.to_owned(),
            chain_id: default.chain_id,
            rpc_url: own_rpc(default.chain_id)
                .or_else(|| lent(default.chain_id))
                .unwrap_or_else(|| default.rpc_url.to_owned()),
            symbol: default.symbol.to_owned(),
            history_url: default.history_url.map(str::to_owned),
            last_data: None,
        })
        .collect();
    sources.extend(others.into_iter().map(|chain| Source {
        name: chain.label,
        chain_id: chain.chain_id,
        rpc_url: chain.rpc_url,
        symbol: chain.symbol,
        history_url: None,
        last_data: None,
    }));
    if let Some(db) = database {
        stamp_last_data(&mut sources, db);
    }
    sources
}

/// The time of the latest stored balance of each source's network (N02).
fn stamp_last_data(sources: &mut [Source], database: &Database) {
    let balances = Balances::new(database.clone());
    for source in sources {
        source.last_data = balances
            .latest_fetched_at(&source.network_key())
            .ok()
            .flatten();
    }
}
