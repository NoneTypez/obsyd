//! Solana in the sources and the connection indicator (N04, ADR 0055): a keyless public node after Bitcoin, an own
//! node under the network key `solana` instead of it, and a node that answers only when it reports the genesis hash
//! of mainnet; it is never asked for an EVM chain id or a Bitcoin tip.

use std::sync::Mutex;

use super::sources::SOLANA_RPC;
use super::{NetMonitor, Source, SourceKind, SourceStatus, resolve_sources};
use crate::commands::btc_data::BitcoinNode;
use crate::commands::btc_data::node::{BtcPage, BtcSums};
use crate::commands::sol_data::node::SolPage;
use crate::commands::sol_data::{MAINNET_GENESIS, SolBalances, SolanaNode};
use crate::commands::{EvmNode, NodeError};
use crate::db::ChainSources;
use crate::db::test_support::memory_database;

const T1: &str = "2026-11-21T10:05:00Z";
const T2: &str = "2026-11-21T10:06:00Z";

/// A node that reports `genesis` (none: silent); every question is kept.
struct Node {
    genesis: Mutex<Option<&'static str>>,
    asked: Mutex<Vec<String>>,
}

impl Node {
    fn new(genesis: Option<&'static str>) -> Self {
        Self {
            genesis: Mutex::new(genesis),
            asked: Mutex::new(Vec::new()),
        }
    }

    fn ask(&self, what: String) {
        self.asked.lock().expect("lock").push(what);
    }
}

impl EvmNode for Node {
    fn chain_id(&self, rpc_url: &str) -> Result<u64, NodeError> {
        self.ask(format!("chainId {rpc_url}"));
        Err(NodeError::Network)
    }

    fn balance(&self, _: &str, _: &str) -> Result<String, NodeError> {
        Err(NodeError::Network)
    }
}

impl BitcoinNode for Node {
    fn tip(&self, api_url: &str) -> Result<u64, NodeError> {
        self.ask(format!("tip {api_url}"));
        Err(NodeError::Network)
    }

    fn btc_balances(&self, _: &str, _: &[String]) -> Result<Vec<BtcSums>, NodeError> {
        Err(NodeError::Network)
    }

    fn btc_history(&self, _: &str, _: &str, _: Option<&str>) -> Result<BtcPage, NodeError> {
        Err(NodeError::Network)
    }
}

impl SolanaNode for Node {
    fn genesis(&self, rpc_url: &str) -> Result<String, NodeError> {
        self.ask(format!("genesis {rpc_url}"));
        let genesis = *self.genesis.lock().expect("lock");
        genesis.map(str::to_owned).ok_or(NodeError::Network)
    }

    fn sol_balances(&self, _: &str, _: &[String], _: &[String]) -> Result<SolBalances, NodeError> {
        Err(NodeError::Network)
    }

    fn sol_token_accounts(&self, _: &str, _: &str, _: &[String]) -> Result<Vec<String>, NodeError> {
        Err(NodeError::Network)
    }

    fn sol_history(
        &self,
        _: &str,
        _: &str,
        _: &str,
        _: Option<&str>,
    ) -> Result<SolPage, NodeError> {
        Err(NodeError::Network)
    }
}

fn solana(sources: Vec<Source>) -> Source {
    let found = sources.into_iter().find(|s| s.kind == SourceKind::Solana);
    found.expect("a Solana source")
}

#[test]
fn solana_is_read_from_a_keyless_public_node_after_bitcoin() {
    let sources = resolve_sources(None);
    let source = &sources[6];
    assert_eq!(
        (
            source.name.as_str(),
            source.kind,
            source.rpc_url.as_str(),
            source.history_url.as_deref(),
            source.symbol.as_str(),
            source.network_key()
        ),
        (
            "Solana",
            SourceKind::Solana,
            "https://api.mainnet-beta.solana.com",
            Some("https://api.mainnet-beta.solana.com"),
            "SOL",
            "solana".to_owned()
        )
    );
    assert_eq!(SOLANA_RPC, "https://api.mainnet-beta.solana.com");
}

#[test]
fn an_own_node_under_the_solana_key_replaces_the_public_one() {
    let database = memory_database();
    ChainSources::new(database.clone())
        .insert("solana", "http://127.0.0.1:8899")
        .expect("adds");
    let source = solana(resolve_sources(Some(&database)));
    assert_eq!(source.rpc_url, "http://127.0.0.1:8899");
    assert_eq!(source.history_url.as_deref(), Some("http://127.0.0.1:8899"));
}

#[test]
fn solana_is_up_only_while_its_node_reports_the_mainnet_genesis() {
    let node = Node::new(Some(MAINNET_GENESIS));
    let monitor = NetMonitor::default();
    let source = solana(resolve_sources(None));
    let status = monitor
        .run_round(std::slice::from_ref(&source), &node, T1)
        .expect("changes");
    let expected = SourceStatus {
        name: "Solana".to_owned(),
        up: true,
        last_ok: Some(T1.to_owned()),
    };
    assert_eq!(status.networks, [expected]);
    assert_eq!(
        *node.asked.lock().expect("lock"),
        [format!("genesis {SOLANA_RPC}")]
    );
    *node.genesis.lock().expect("lock") = Some("EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG");
    let status = monitor.run_round(&[source], &node, T2).expect("changes");
    assert!(!status.networks[0].up, "a devnet node is not the source");
    assert_eq!(status.networks[0].last_ok.as_deref(), Some(T1));
}

crate::commands::ton_data::silent_ton_node!(Node);
crate::commands::cosmos_data::silent_cosmos_node!(Node);
crate::commands::sui_data::silent_sui_node!(Node);
