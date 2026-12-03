//! The data sources of the networks (X02, ADR 0037): the public default of each network the core can ask, an
//! own RPC from `chain_sources` instead of it, and the own EVM networks. Bitcoin (N03, ADR 0054) is one more
//! source of another kind: an Esplora API; Solana (N04, ADR 0055) a third: a Solana JSON-RPC node; TON (N05,
//! ADR 0056) a fourth: toncenter API v3; the Cosmos Hub (N06, ADR 0057) a fifth: a Cosmos SDK REST node; Sui (N07,
//! ADR 0058) a sixth: the Sui GraphQL service.

use super::keys::{SOURCE_KEYS, SourceKeys};
use crate::db::{Balances, ChainSources, Database, EvmChains};
use crate::signer::{bitcoin, cosmos, solana, sui, ton};

/// The keyless Esplora the core reads Bitcoin from (N03, ADR 0054); `chain_sources` under `bitcoin` replaces it.
pub const BITCOIN_API: &str = "https://mempool.space/api";
const BITCOIN_NAME: &str = "Bitcoin";
const BITCOIN_SYMBOL: &str = "BTC";
/// The keyless public node the core reads Solana from (N04, ADR 0055): the cluster's own, since publicnode wants a
/// personal token for token accounts and keeps no older history; `chain_sources` under `solana` replaces it.
pub const SOLANA_RPC: &str = "https://api.mainnet-beta.solana.com";
const SOLANA_NAME: &str = "Solana";
const SOLANA_SYMBOL: &str = "SOL";
/// The keyless REST node the core reads the Cosmos Hub from (N06, ADR 0057): balances and both history feeds in one
/// place; `chain_sources` under `cosmos` replaces it.
pub const COSMOS_REST: &str = "https://cosmos-rest.publicnode.com";
const COSMOS_NAME: &str = "Cosmos Hub";
const COSMOS_SYMBOL: &str = "ATOM";
/// The keyless API the core reads TON from (N05, ADR 0056): toncenter API v3, one request a second without a key,
/// balances of many wallets in one request; `chain_sources` under `ton` replaces it.
pub const TON_API: &str = "https://toncenter.com/api/v3";
const TON_NAME: &str = "TON";
const TON_SYMBOL: &str = "TON";
/// The keyless service the core reads Sui from (N07, ADR 0058): the GraphQL service of Mysten Labs (the public
/// JSON-RPC of the full nodes is switched off); `chain_sources` under `sui` replaces it.
pub const SUI_GRAPHQL: &str = "https://graphql.mainnet.sui.io/graphql";
const SUI_NAME: &str = "Sui";
const SUI_SYMBOL: &str = "SUI";

/// How a source is asked: an EVM RPC (its chain id answers), an Esplora API (its newest block answers), a Solana
/// node (the genesis hash of mainnet answers), a toncenter API (the global id of mainnet answers) or a Cosmos SDK REST
/// node (the chain id of the Hub answers) or a Sui GraphQL service (the chain identifier of mainnet answers).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SourceKind {
    Evm,
    Bitcoin,
    Solana,
    Cosmos,
    Ton,
    Sui,
}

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
    /// The chain id an EVM RPC must report; 0 for a source of another kind.
    pub chain_id: u64,
    /// The EVM RPC, or the base of the Esplora API.
    pub rpc_url: String,
    /// The native coin.
    pub symbol: String,
    /// The explorer whose API gives the history (N02), if the network has one the core knows.
    pub history_url: Option<String>,
    /// The time of the latest stored balance of this network (N02): the last data after a restart.
    pub last_data: Option<String>,
    pub kind: SourceKind,
}

impl Source {
    /// The network key of balances and history: `evm:<chain id>`, `bitcoin`, `solana`, `cosmos`, `ton` or `sui`.
    pub fn network_key(&self) -> String {
        match self.kind {
            SourceKind::Evm => network_key(self.chain_id),
            SourceKind::Bitcoin => bitcoin::CHAIN_KEY.to_owned(),
            SourceKind::Solana => solana::CHAIN_KEY.to_owned(),
            SourceKind::Cosmos => cosmos::CHAIN_KEY.to_owned(),
            SourceKind::Ton => ton::CHAIN_KEY.to_owned(),
            SourceKind::Sui => sui::CHAIN_KEY.to_owned(),
        }
    }
}

/// A source of a network without chain ids: the own one stored under its network key, else the public one; its
/// balances and its history come from the same place.
fn keyed_source(
    database: Option<&Database>,
    keys: &SourceKeys,
    kind: SourceKind,
    (name, public, symbol): (&str, &str, &str),
) -> Source {
    let key = match kind {
        SourceKind::Solana => solana::CHAIN_KEY,
        SourceKind::Cosmos => cosmos::CHAIN_KEY,
        SourceKind::Ton => ton::CHAIN_KEY,
        SourceKind::Sui => sui::CHAIN_KEY,
        _ => bitcoin::CHAIN_KEY,
    };
    let own = own_address(database, keys, key);
    let url = own.unwrap_or_else(|| public.to_owned());
    Source {
        name: name.to_owned(),
        chain_id: 0,
        rpc_url: url.clone(),
        symbol: symbol.to_owned(),
        history_url: Some(url),
        last_data: None,
        kind,
    }
}

/// Bitcoin, Solana, the Cosmos Hub, TON, then Sui (the order of the reference): the networks without chain ids, after
/// the EVM defaults.
fn keyed_sources(database: Option<&Database>, keys: &SourceKeys) -> [Source; 5] {
    let bitcoin = (BITCOIN_NAME, BITCOIN_API, BITCOIN_SYMBOL);
    let solana = (SOLANA_NAME, SOLANA_RPC, SOLANA_SYMBOL);
    let cosmos = (COSMOS_NAME, COSMOS_REST, COSMOS_SYMBOL);
    let ton = (TON_NAME, TON_API, TON_SYMBOL);
    let sui = (SUI_NAME, SUI_GRAPHQL, SUI_SYMBOL);
    [
        keyed_source(database, keys, SourceKind::Bitcoin, bitcoin),
        keyed_source(database, keys, SourceKind::Solana, solana),
        keyed_source(database, keys, SourceKind::Cosmos, cosmos),
        keyed_source(database, keys, SourceKind::Ton, ton),
        keyed_source(database, keys, SourceKind::Sui, sui),
    ]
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
    resolve_sources_with(database, &SOURCE_KEYS)
}

/// The own address of a network with its kept key in it (S02), or `None` for its public source.
fn own_address(database: Option<&Database>, keys: &SourceKeys, network: &str) -> Option<String> {
    let url = ChainSources::new(database?.clone())
        .for_chain(network)
        .ok()
        .flatten()?;
    Some(keys.address(network, url))
}

/// `resolve_sources` with the keys given (tests).
pub fn resolve_sources_with(database: Option<&Database>, keys: &SourceKeys) -> Vec<Source> {
    let own_rpc = |chain_id: u64| own_address(database, keys, &network_key(chain_id));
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
            kind: SourceKind::Evm,
        })
        .collect();
    sources.extend(keyed_sources(database, keys));
    sources.extend(others.into_iter().map(|chain| Source {
        name: chain.label,
        chain_id: chain.chain_id,
        // An own network takes an own RPC set for it on the settings screen (S02) over the one it was added with.
        rpc_url: own_rpc(chain.chain_id).unwrap_or(chain.rpc_url),
        symbol: chain.symbol,
        history_url: None,
        last_data: None,
        kind: SourceKind::Evm,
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
