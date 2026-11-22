//! Sui through the refresh of every network (N07, ADR 0058): a Sui wallet is read from its GraphQL service into
//! `balances` and `transactions` under the network key `sui`, beside the other wallets; a service of another network
//! or a silent one is named in the report and keeps the last data.

use super::balances::refresh_balances_with;
use super::fake_node::{FakeNode, LATER, NOW, ethereum};
use super::fake_sui::{digest_of, sui_at};
use super::history::refresh_history_with;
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
fn a_sui_wallet_gets_its_sui_beside_the_evm_wallets_and_no_unheld_coin() {
    let fixture = opened();
    let evm = wallets(&fixture, ChainKey::Evm, 1);
    let sui = wallets(&fixture, ChainKey::Sui, 2);
    let node = FakeNode::new(1);
    let sources = [ethereum("http://eth"), sui_at("http://sui")];
    let report = refresh_balances_with(&fixture, &node, &sources, None, NOW).0;
    assert_eq!(report.expect("refreshes").failed, Vec::<String>::new());
    let row = (
        "sui".to_owned(),
        "SUI".to_owned(),
        "2000000000".to_owned(),
        9,
        NOW.to_owned(),
    );
    assert_eq!(balances(&fixture, &sui[1].0), [row]);
    assert!(balances(&fixture, &evm[0].0).iter().all(|b| b.0 == "evm:1"));
    assert_eq!(node.asked("sui_balances"), ["sui_balances http://sui 2 1"]);
    assert_eq!(node.asked("sui_network"), ["sui_network http://sui"]);
}

#[test]
fn a_service_of_another_network_or_a_silent_one_is_named_and_writes_nothing() {
    let fixture = opened();
    let sui = wallets(&fixture, ChainKey::Sui, 1);
    let node = FakeNode::new(1);
    let mainnet = [sui_at("http://sui")];
    refresh_balances_with(&fixture, &node, &mainnet, None, NOW)
        .0
        .expect("refreshes");
    let testnet = [sui_at("http://testnet.sui")];
    let report = refresh_balances_with(&fixture, &node, &testnet, None, LATER).0;
    assert_eq!(report.expect("refreshes").failed, ["Sui"]);
    assert!(node.asked("sui_balances http://testnet").is_empty());
    node.down.set(true);
    let report = refresh_balances_with(&fixture, &node, &mainnet, None, LATER).0;
    assert_eq!(report.expect("refreshes").failed, ["Sui"]);
    assert!(balances(&fixture, &sui[0].0).iter().all(|b| b.4 == NOW));
}

#[test]
fn sui_history_reads_the_feed_by_cursor_and_stops_at_a_settled_entry() {
    let fixture = opened();
    let sui = wallets(&fixture, ChainKey::Sui, 1);
    let address = &sui[0].1;
    let node = FakeNode::new(1);
    let sources = [ethereum("http://eth"), sui_at("http://sui")];
    let report = refresh_history_with(&fixture, &node, &sources, None, NOW).0;
    assert_eq!(report.expect("refreshes").written, 4);
    let rows = Transactions::new(database(&fixture))
        .for_wallet(&sui[0].0, 10, 0)
        .expect("reads");
    let out = rows
        .iter()
        .find(|r| r.hash == digest_of(address, 1, 1))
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
            "sui",
            "SUI",
            "500000000",
            9,
            TxDirection::Out,
            TxStatus::Confirmed
        )
    );
    let page = |n: u32| format!("sui_history http://sui {address} {n}");
    assert_eq!(node.asked("sui_history"), [page(1), page(2)]);
    refresh_history_with(&fixture, &node, &sources, None, LATER)
        .0
        .expect("refreshes");
    assert_eq!(
        node.asked("sui_history").len(),
        3,
        "the second refresh reads one page"
    );
}

#[test]
fn a_silent_service_is_named_in_the_history_report() {
    let fixture = opened();
    wallets(&fixture, ChainKey::Sui, 1);
    let node = FakeNode::new(1);
    node.down.set(true);
    let report = refresh_history_with(&fixture, &node, &[sui_at("http://sui")], None, NOW).0;
    assert_eq!(report.expect("refreshes").failed, ["Sui"]);
}
