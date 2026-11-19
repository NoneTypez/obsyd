//! Own EVM networks behind the commands (N01, ADR 0036) with a stand-in node: the chain id is checked at the RPC
//! before anything is stored, the balance is read for a stored wallet. The real node test is
//! `tests/evm_chain_flow.rs`.

use std::cell::RefCell;

use super::flow::{add_chain_with, list_chains_with, native_balance_with};
use super::{BalanceRequest, ChainError, EvmNode, NewEvmNetwork, NodeError};
use crate::commands::test_fixture::{Fixture, opened};
use crate::commands::{ChainKey, GenerateWallets};

const WEI: &str = "1234500000000000000";

/// Answers like a node: a fixed chain id and balance, or a failure. Records what it was asked.
struct StubNode {
    chain_id: Result<u64, NodeError>,
    asked: RefCell<Vec<String>>,
}

impl StubNode {
    fn reporting(chain_id: u64) -> Self {
        Self {
            chain_id: Ok(chain_id),
            asked: RefCell::new(Vec::new()),
        }
    }

    fn failing(error: NodeError) -> Self {
        Self {
            chain_id: Err(error),
            asked: RefCell::new(Vec::new()),
        }
    }
}

impl EvmNode for StubNode {
    fn chain_id(&self, rpc_url: &str) -> Result<u64, NodeError> {
        self.asked.borrow_mut().push(format!("chainId {rpc_url}"));
        self.chain_id
    }

    fn balance(&self, rpc_url: &str, address: &str) -> Result<String, NodeError> {
        self.asked
            .borrow_mut()
            .push(format!("balance {rpc_url} {address}"));
        self.chain_id.map(|_| WEI.to_owned())
    }
}

fn network(chain_id: u64) -> NewEvmNetwork {
    NewEvmNetwork {
        label: " Fictional Net ".to_owned(),
        chain_id,
        rpc_url: "http://127.0.0.1:8545".to_owned(),
        symbol: " FICT ".to_owned(),
    }
}

fn add(
    fixture: &Fixture,
    node: &StubNode,
    request: NewEvmNetwork,
) -> Result<super::EvmNetwork, ChainError> {
    add_chain_with(fixture, node, request).0
}

#[test]
fn a_network_whose_rpc_reports_its_chain_id_is_stored_trimmed_and_listed() {
    let fixture = opened();
    let added = add(&fixture, &StubNode::reporting(31_337), network(31_337)).expect("adds");
    assert_eq!(
        (added.label.as_str(), added.symbol.as_str()),
        ("Fictional Net", "FICT")
    );
    assert_eq!(added.chain_id, 31_337);
    assert_eq!(list_chains_with(&fixture).0, Ok(vec![added]));
}

#[test]
fn a_network_whose_rpc_reports_another_chain_id_is_refused_and_not_stored() {
    let fixture = opened();
    let result = add(&fixture, &StubNode::reporting(1), network(31_337));
    assert_eq!(result, Err(ChainError::ChainIdMismatch { reported: 1 }));
    assert_eq!(list_chains_with(&fixture).0, Ok(vec![]));
}

#[test]
fn a_silent_rpc_and_a_missing_sidecar_have_their_own_refusals() {
    let fixture = opened();
    let silent = StubNode::failing(NodeError::Network);
    assert_eq!(
        add(&fixture, &silent, network(31_337)),
        Err(ChainError::NetworkUnavailable)
    );
    let absent = StubNode::failing(NodeError::NoSidecar);
    assert_eq!(
        add(&fixture, &absent, network(31_337)),
        Err(ChainError::SidecarUnavailable)
    );
}

/// The sample network with one field changed.
fn changed(change: impl FnOnce(&mut NewEvmNetwork)) -> NewEvmNetwork {
    let mut request = network(31_337);
    change(&mut request);
    request
}

#[test]
fn bad_fields_are_refused_before_the_node_is_asked() {
    let fixture = opened();
    let node = StubNode::reporting(31_337);
    let cases = [
        (
            changed(|n| n.label = "  ".to_owned()),
            ChainError::InvalidLabel,
        ),
        (
            changed(|n| n.label = "L".repeat(65)),
            ChainError::InvalidLabel,
        ),
        (
            changed(|n| n.symbol = String::new()),
            ChainError::InvalidSymbol,
        ),
        (
            changed(|n| n.symbol = "TOOLONGSYMBOL".to_owned()),
            ChainError::InvalidSymbol,
        ),
        (network(0), ChainError::InvalidChainId),
        (network(1 << 53), ChainError::InvalidChainId),
        (
            changed(|n| n.rpc_url = "ftp://127.0.0.1".to_owned()),
            ChainError::InvalidRpcUrl,
        ),
        (
            changed(|n| n.rpc_url = "http://a b".to_owned()),
            ChainError::InvalidRpcUrl,
        ),
        (
            changed(|n| n.rpc_url = "https://".to_owned()),
            ChainError::InvalidRpcUrl,
        ),
        (
            changed(|n| n.rpc_url = "http:///path".to_owned()),
            ChainError::InvalidRpcUrl,
        ),
    ];
    for (request, refusal) in cases {
        assert_eq!(add(&fixture, &node, request), Err(refusal));
    }
    assert!(node.asked.borrow().is_empty());
}

#[test]
fn a_taken_chain_id_is_refused_without_asking_the_node() {
    let fixture = opened();
    add(&fixture, &StubNode::reporting(31_337), network(31_337)).expect("adds");
    let node = StubNode::reporting(31_337);
    assert_eq!(
        add(&fixture, &node, network(31_337)),
        Err(ChainError::ChainIdTaken)
    );
    assert!(node.asked.borrow().is_empty());
}

#[test]
fn a_locked_vault_neither_adds_nor_lists() {
    let fixture = opened();
    let _ = fixture.call(|v| {
        v.lock();
        Ok(())
    });
    let node = StubNode::reporting(31_337);
    assert_eq!(
        add(&fixture, &node, network(31_337)),
        Err(ChainError::Locked)
    );
    assert_eq!(list_chains_with(&fixture).0, Err(ChainError::Locked));
}

#[test]
fn the_balance_of_a_stored_wallet_is_read_at_the_rpc_of_its_network() {
    let fixture = opened();
    let node = StubNode::reporting(31_337);
    add(&fixture, &node, network(31_337)).expect("adds");
    let request = GenerateWallets {
        chain: ChainKey::Evm,
        count: 1,
    };
    let wallet = fixture
        .call(|v| Ok(crate::commands::wallets::generate_with(v, &request)))
        .0
        .expect("runs")
        .expect("generates")
        .remove(0);
    let ask = BalanceRequest {
        chain_id: 31_337,
        wallet_id: wallet.id.clone(),
    };
    let balance = native_balance_with(&fixture, &node, ask).0.expect("reads");
    assert_eq!(
        (
            balance.amount_raw.as_str(),
            balance.decimals,
            balance.symbol.as_str()
        ),
        (WEI, 18, "FICT")
    );
    let expected = format!("balance http://127.0.0.1:8545 {}", wallet.address);
    assert_eq!(node.asked.borrow().last(), Some(&expected));
}

#[test]
fn a_balance_of_an_unknown_network_or_wallet_is_refused() {
    let fixture = opened();
    let node = StubNode::reporting(31_337);
    let ask = |chain_id, wallet_id: &str| BalanceRequest {
        chain_id,
        wallet_id: wallet_id.to_owned(),
    };
    assert_eq!(
        native_balance_with(&fixture, &node, ask(5, "x")).0,
        Err(ChainError::UnknownChain)
    );
    add(&fixture, &node, network(31_337)).expect("adds");
    let missing = "00000000-0000-4000-8000-000000000000";
    assert_eq!(
        native_balance_with(&fixture, &node, ask(31_337, missing)).0,
        Err(ChainError::UnknownWallet)
    );
}
