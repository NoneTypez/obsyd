//! Bitcoin in the connection indicator (N03, ADR 0054): its Esplora answers when it gives the newest block, and it
//! is never asked for an EVM chain id.

use std::sync::Mutex;

use super::sources::BITCOIN_API;
use super::{NetMonitor, Source, SourceKind, SourceStatus, resolve_sources};
use crate::commands::btc_data::BitcoinNode;
use crate::commands::btc_data::node::{BtcPage, BtcSums};
use crate::commands::sol_data::node::SolPage;
use crate::commands::sol_data::{SolBalances, SolanaNode};
use crate::commands::{EvmNode, NodeError};

const T1: &str = "2026-11-21T10:05:00Z";
const T2: &str = "2026-11-21T10:06:00Z";

/// An Esplora that answers while `up`; every question is kept.
struct Esplora {
    up: Mutex<bool>,
    asked: Mutex<Vec<String>>,
}

impl Esplora {
    fn new(up: bool) -> Self {
        Self {
            up: Mutex::new(up),
            asked: Mutex::new(Vec::new()),
        }
    }

    fn ask(&self, what: String) {
        self.asked.lock().expect("lock").push(what);
    }
}

impl EvmNode for Esplora {
    fn chain_id(&self, rpc_url: &str) -> Result<u64, NodeError> {
        self.ask(format!("chainId {rpc_url}"));
        Err(NodeError::Network)
    }

    fn balance(&self, _: &str, _: &str) -> Result<String, NodeError> {
        Err(NodeError::Network)
    }
}

impl BitcoinNode for Esplora {
    fn tip(&self, api_url: &str) -> Result<u64, NodeError> {
        self.ask(format!("tip {api_url}"));
        if *self.up.lock().expect("lock") {
            Ok(976_940)
        } else {
            Err(NodeError::Network)
        }
    }

    fn btc_balances(&self, _: &str, _: &[String]) -> Result<Vec<BtcSums>, NodeError> {
        Err(NodeError::Network)
    }

    fn btc_history(&self, _: &str, _: &str, _: Option<&str>) -> Result<BtcPage, NodeError> {
        Err(NodeError::Network)
    }
}

impl SolanaNode for Esplora {
    fn genesis(&self, _: &str) -> Result<String, NodeError> {
        Err(NodeError::Network)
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

fn bitcoin() -> Source {
    let sources = resolve_sources(None);
    let found = sources.into_iter().find(|s| s.kind == SourceKind::Bitcoin);
    found.expect("a Bitcoin source")
}

#[test]
fn bitcoin_is_up_while_its_explorer_gives_the_newest_block() {
    let node = Esplora::new(true);
    let monitor = NetMonitor::default();
    let status = monitor.run_round(&[bitcoin()], &node, T1).expect("changes");
    let expected = SourceStatus {
        name: "Bitcoin".to_owned(),
        up: true,
        last_ok: Some(T1.to_owned()),
    };
    assert_eq!(status.networks, [expected]);
    assert_eq!(
        *node.asked.lock().expect("lock"),
        [format!("tip {BITCOIN_API}")]
    );
    *node.up.lock().expect("lock") = false;
    let status = monitor.run_round(&[bitcoin()], &node, T2).expect("changes");
    assert!(!status.networks[0].up);
    assert_eq!(status.networks[0].last_ok.as_deref(), Some(T1));
}

crate::commands::ton_data::silent_ton_node!(Esplora);
crate::commands::cosmos_data::silent_cosmos_node!(Esplora);
crate::commands::sui_data::silent_sui_node!(Esplora);
