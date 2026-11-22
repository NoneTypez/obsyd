//! The Cosmos Hub through the refresh of every network (N06, ADR 0057): a Cosmos wallet is read from its node into
//! `balances` and `transactions` under the network key `cosmos`, beside the other wallets; a node of another network or
//! a silent one is named in the report and keeps the last data.

use super::balances::refresh_balances_with;
use super::fake_cosmos::{cosmos_at, tx_of};
use super::fake_node::{FakeNode, LATER, NOW, ethereum};
use super::history::refresh_history_with;
use crate::commands::cosmos_data::Feed;
use crate::commands::test_fixture::{Fixture, opened};
use crate::commands::{ChainKey, GenerateWallets, generate_with};
use crate::db::{Balances, Database, Transactions, TxDirection, TxStatus};
use crate::vault::VaultState;

fn wallets(fixture: &Fixture, chain: ChainKey, count: u32) -> Vec<(String, String)> {
    let request = GenerateWallets { chain, count };
    let created = fixture.call(|v| Ok(generate_with(v, &request))).0;
    let created = created.expect("call").expect("generates");
    created.into_iter().map(|w| (w.id, w.address)).collect()
}

fn database(fixture: &Fixture) -> Database {
    fixture
        .call(|v| Ok(matches!(v.status()?, VaultState::Unlocked).then(|| v.store_mut().database())))
        .0
        .expect("call")
        .expect("open")
}

fn balances(fixture: &Fixture, wallet: &str) -> Vec<(String, String, String, u32, String)> {
    let rows = Balances::new(database(fixture))
        .for_wallet(wallet)
        .expect("reads");
    rows.into_iter()
        .map(|b| (b.chain_key, b.asset, b.amount_raw, b.decimals, b.fetched_at))
        .collect()
}

#[test]
fn a_cosmos_wallet_gets_its_atom_beside_the_evm_wallets() {
    let fixture = opened();
    let evm = wallets(&fixture, ChainKey::Evm, 1);
    let cosmos = wallets(&fixture, ChainKey::Cosmos, 2);
    let node = FakeNode::new(1);
    let sources = [ethereum("http://eth"), cosmos_at("http://hub")];
    let report = refresh_balances_with(&fixture, &node, &sources, None, NOW).0;
    assert_eq!(report.expect("refreshes").failed, Vec::<String>::new());
    let row = (
        "cosmos".to_owned(),
        "ATOM".to_owned(),
        "2000000".to_owned(),
        6,
        NOW.to_owned(),
    );
    assert_eq!(balances(&fixture, &cosmos[1].0), [row]);
    assert!(balances(&fixture, &evm[0].0).iter().all(|b| b.0 == "evm:1"));
    assert_eq!(
        node.asked("cosmos_balances"),
        ["cosmos_balances http://hub 2"]
    );
    assert_eq!(node.asked("cosmos_network"), ["cosmos_network http://hub"]);
}

#[test]
fn a_node_of_another_network_or_a_silent_one_is_named_and_writes_nothing() {
    let fixture = opened();
    let cosmos = wallets(&fixture, ChainKey::Cosmos, 1);
    let node = FakeNode::new(1);
    let hub = [cosmos_at("http://hub")];
    refresh_balances_with(&fixture, &node, &hub, None, NOW)
        .0
        .expect("refreshes");
    let testnet = [cosmos_at("http://testnet.hub")];
    let report = refresh_balances_with(&fixture, &node, &testnet, None, LATER).0;
    assert_eq!(report.expect("refreshes").failed, ["Cosmos Hub"]);
    assert!(node.asked("cosmos_balances http://testnet").is_empty());
    node.down.set(true);
    let report = refresh_balances_with(&fixture, &node, &hub, None, LATER).0;
    assert_eq!(report.expect("refreshes").failed, ["Cosmos Hub"]);
    assert!(balances(&fixture, &cosmos[0].0).iter().all(|b| b.4 == NOW));
}

#[test]
fn cosmos_history_reads_both_feeds_and_stops_at_a_settled_entry() {
    let fixture = opened();
    let cosmos = wallets(&fixture, ChainKey::Cosmos, 1);
    let address = &cosmos[0].1;
    let node = FakeNode::new(1);
    let sources = [ethereum("http://eth"), cosmos_at("http://hub")];
    let report = refresh_history_with(&fixture, &node, &sources, None, NOW).0;
    assert_eq!(report.expect("refreshes").written, 4);
    let rows = Transactions::new(database(&fixture))
        .for_wallet(&cosmos[0].0, 10, 0)
        .expect("reads");
    let out = rows
        .iter()
        .find(|r| r.hash == tx_of(address, Feed::Spent, 1))
        .expect("stored");
    assert_eq!(
        (
            out.chain_key.as_str(),
            out.asset.as_str(),
            out.amount_raw.as_str(),
            out.decimals,
            out.direction,
            out.status
        ),
        (
            "cosmos",
            "ATOM",
            "500000",
            6,
            TxDirection::Out,
            TxStatus::Confirmed
        )
    );
    let feed = |name: &str, page: u32| format!("cosmos_history http://hub {address} {name} {page}");
    assert_eq!(
        node.asked("cosmos_history"),
        [
            feed("Spent", 1),
            feed("Spent", 2),
            feed("Received", 1),
            feed("Received", 2)
        ]
    );
    refresh_history_with(&fixture, &node, &sources, None, LATER)
        .0
        .expect("refreshes");
    assert_eq!(
        node.asked("cosmos_history").len(),
        6,
        "the second refresh reads one page a feed"
    );
}

#[test]
fn a_silent_node_is_named_in_the_history_report() {
    let fixture = opened();
    wallets(&fixture, ChainKey::Cosmos, 1);
    let node = FakeNode::new(1);
    node.down.set(true);
    let report = refresh_history_with(&fixture, &node, &[cosmos_at("http://hub")], None, NOW).0;
    assert_eq!(report.expect("refreshes").failed, ["Cosmos Hub"]);
}
