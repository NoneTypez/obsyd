//! The default EVM networks (N08, ADR 0040): five public sources in the order of the reference, an own RPC kept
//! under the network key, and an own network with a default chain id that lends its RPC instead of doubling it.

use super::sources::BITCOIN_API;
use zeroize::Zeroizing;

use super::sources::TON_API;
use super::{
    DEFAULT_SOURCES, Source, SourceKeys, SourceKind, resolve_sources, resolve_sources_with,
};
use crate::db::test_support::memory_database;
use crate::db::{ChainSources, Database, EvmChains, NewEvmChain};

/// Name, chain id, native coin and keyless explorer of each default, as `EVM_ORDER` of the reference lists them.
const EXPECTED: [(&str, u64, &str, Option<&str>); 5] = [
    ("Ethereum", 1, "ETH", Some("https://eth.blockscout.com")),
    ("BSC", 56, "BNB", None),
    ("Arbitrum", 42_161, "ETH", None),
    ("Optimism", 10, "ETH", Some("https://explorer.optimism.io")),
    ("Base", 8453, "ETH", None),
];

fn rpc_of<'a>(sources: &'a [Source], name: &str) -> &'a str {
    &sources
        .iter()
        .find(|s| s.name == name)
        .expect("a source")
        .rpc_url
}

fn public_rpc(name: &str) -> &'static str {
    DEFAULT_SOURCES
        .iter()
        .find(|s| s.name == name)
        .expect("a default")
        .rpc_url
}

fn own_arbitrum(database: &Database, rpc_url: &str) {
    EvmChains::new(database.clone())
        .insert(NewEvmChain {
            label: "Arbitrum One".to_owned(),
            chain_id: 42_161,
            rpc_url: rpc_url.to_owned(),
            symbol: "ETH".to_owned(),
        })
        .expect("adds");
}

#[test]
fn five_networks_are_read_without_settings_in_the_order_of_the_reference() {
    let defaults: Vec<_> = DEFAULT_SOURCES
        .iter()
        .map(|s| (s.name, s.chain_id, s.symbol, s.history_url))
        .collect();
    assert_eq!(defaults, EXPECTED);
    for default in DEFAULT_SOURCES {
        assert!(
            default.rpc_url.starts_with("https://")
                && default.rpc_url.ends_with("-rpc.publicnode.com"),
            "a public node without a key: {}",
            default.rpc_url
        );
    }
    let sources = resolve_sources(None);
    let keys: Vec<String> = sources.iter().map(Source::network_key).collect();
    assert_eq!(
        keys,
        [
            "evm:1",
            "evm:56",
            "evm:42161",
            "evm:10",
            "evm:8453",
            "bitcoin",
            "solana",
            "cosmos",
            "ton",
            "sui"
        ]
    );
    assert!(
        sources
            .iter()
            .zip(DEFAULT_SOURCES)
            .all(|(s, d)| s.rpc_url == d.rpc_url && s.history_url.as_deref() == d.history_url)
    );
    assert_eq!(resolve_sources(Some(&memory_database())), sources);
}

#[test]
fn an_own_rpc_is_kept_under_the_network_key_and_replaces_only_its_network() {
    let database = memory_database();
    let own = ChainSources::new(database.clone());
    own.insert("evm:42161", "http://127.0.0.1:8545/arbitrum")
        .expect("adds");
    own.insert("evm", "http://127.0.0.1:8545/old-key")
        .expect("adds");
    let sources = resolve_sources(Some(&database));
    assert_eq!(
        rpc_of(&sources, "Arbitrum"),
        "http://127.0.0.1:8545/arbitrum"
    );
    for name in ["Ethereum", "BSC", "Optimism", "Base"] {
        assert_eq!(rpc_of(&sources, name), public_rpc(name));
    }
}

#[test]
fn an_own_network_with_a_default_chain_id_lends_its_rpc_and_adds_no_second_source() {
    let database = memory_database();
    own_arbitrum(&database, "http://127.0.0.1:8547");
    let sources = resolve_sources(Some(&database));
    // The five EVM defaults, Bitcoin, Solana, the Cosmos Hub, TON and Sui; the lending own network is no source of
    // its own.
    assert_eq!(sources.len(), DEFAULT_SOURCES.len() + 5);
    let arbitrum = &sources[2];
    assert_eq!(
        (
            arbitrum.name.as_str(),
            arbitrum.chain_id,
            arbitrum.rpc_url.as_str()
        ),
        ("Arbitrum", 42_161, "http://127.0.0.1:8547")
    );
}

#[test]
fn the_own_rpc_of_a_network_wins_over_an_own_network_with_its_chain_id() {
    let database = memory_database();
    own_arbitrum(&database, "http://127.0.0.1:8547");
    ChainSources::new(database.clone())
        .insert("evm:42161", "http://127.0.0.1:8545/arbitrum")
        .expect("adds");
    let sources = resolve_sources(Some(&database));
    // The five EVM defaults, Bitcoin, Solana, the Cosmos Hub, TON and Sui; the lending own network is no source of
    // its own.
    assert_eq!(sources.len(), DEFAULT_SOURCES.len() + 5);
    assert_eq!(
        rpc_of(&sources, "Arbitrum"),
        "http://127.0.0.1:8545/arbitrum"
    );
}

#[test]
fn bitcoin_is_read_from_a_keyless_esplora_after_the_evm_networks() {
    let sources = resolve_sources(None);
    let bitcoin = &sources[5];
    assert_eq!(
        (
            bitcoin.name.as_str(),
            bitcoin.kind,
            bitcoin.rpc_url.as_str(),
            bitcoin.history_url.as_deref(),
            bitcoin.symbol.as_str()
        ),
        (
            "Bitcoin",
            SourceKind::Bitcoin,
            "https://mempool.space/api",
            Some("https://mempool.space/api"),
            "BTC"
        )
    );
    assert_eq!(BITCOIN_API, "https://mempool.space/api");
    assert!(sources[..5].iter().all(|s| s.kind == SourceKind::Evm));
}

#[test]
fn an_own_esplora_under_the_bitcoin_key_replaces_the_public_one() {
    let database = memory_database();
    ChainSources::new(database.clone())
        .insert("bitcoin", "http://127.0.0.1:3002/api")
        .expect("adds");
    let sources = resolve_sources(Some(&database));
    let bitcoin = sources
        .iter()
        .find(|s| s.name == "Bitcoin")
        .expect("a source");
    assert_eq!(bitcoin.rpc_url, "http://127.0.0.1:3002/api");
    assert_eq!(
        bitcoin.history_url.as_deref(),
        Some("http://127.0.0.1:3002/api")
    );
}

#[test]
fn a_kept_key_goes_into_the_address_of_the_own_source_only() {
    let database = memory_database();
    let own = ChainSources::new(database.clone());
    own.set("evm:1", "https://eth-mainnet.g.alchemy.com/v2", None)
        .expect("sets");
    own.set("solana", "https://mainnet.helius-rpc.com/", None)
        .expect("sets");
    let keys = SourceKeys::default();
    keys.set("evm:1", Zeroizing::new("fictional-key-1".to_owned()));
    keys.set("solana", Zeroizing::new("fictional-key-2".to_owned()));
    keys.set("ton", Zeroizing::new("fictional-key-3".to_owned()));
    let sources = resolve_sources_with(Some(&database), &keys);
    assert_eq!(
        rpc_of(&sources, "Ethereum"),
        "https://eth-mainnet.g.alchemy.com/v2/fictional-key-1"
    );
    let solana = sources
        .iter()
        .find(|s| s.name == "Solana")
        .expect("a source");
    assert_eq!(
        solana.rpc_url,
        "https://mainnet.helius-rpc.com/?api-key=fictional-key-2"
    );
    assert_eq!(solana.history_url.as_deref(), Some(solana.rpc_url.as_str()));
    // A key of a network on its public source is not used: the public source takes none.
    assert_eq!(rpc_of(&sources, "TON"), TON_API);
    keys.clear();
    assert_eq!(
        rpc_of(&resolve_sources_with(Some(&database), &keys), "Ethereum"),
        "https://eth-mainnet.g.alchemy.com/v2"
    );
}
