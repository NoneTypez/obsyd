//! TON through the refresh of every network (N05, ADR 0056): a TON wallet is read from its API into `balances` and
//! `transactions` under the network key `ton`, beside the other wallets; an API of the test network or a silent one
//! is named in the report and keeps the last data.

use super::balances::refresh_balances_with;
use super::fake_node::{FakeNode, LATER, NOW, ethereum};
use super::fake_ton::{ton_at, trace_of};
use super::history::refresh_history_with;
use crate::commands::test_fixture::{Fixture, opened};
use crate::commands::{ChainKey, GenerateWallets, generate_with};
use crate::db::{Balances, Database, Transactions, TxDirection, TxStatus};
use crate::signer::ton::TonAddress;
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
fn a_ton_wallet_gets_its_ton_and_listed_jettons_beside_the_evm_wallets() {
    let fixture = opened();
    let evm = wallets(&fixture, ChainKey::Evm, 1);
    let ton = wallets(&fixture, ChainKey::Ton, 2);
    let node = FakeNode::new(1);
    let sources = [ethereum("http://eth"), ton_at("http://ton")];
    let report = refresh_balances_with(&fixture, &node, &sources, None, NOW).0;
    assert_eq!(report.expect("refreshes").failed, Vec::<String>::new());
    let row = |asset: &str, amount: &str, decimals: u32| {
        let at = NOW.to_owned();
        (
            "ton".to_owned(),
            asset.to_owned(),
            amount.to_owned(),
            decimals,
            at,
        )
    };
    let mut second = balances(&fixture, &ton[1].0);
    second.sort();
    assert_eq!(
        second,
        [row("TON", "2000000000", 9), row("USDT", "7000000", 6)]
    );
    assert!(balances(&fixture, &evm[0].0).iter().all(|b| b.0 == "evm:1"));
    assert_eq!(node.asked("ton_balances"), ["ton_balances http://ton 2 1"]);
    assert_eq!(node.asked("network"), ["network http://ton"]);
}

#[test]
fn an_api_of_the_test_network_or_a_silent_one_is_named_and_writes_nothing() {
    let fixture = opened();
    let ton = wallets(&fixture, ChainKey::Ton, 1);
    let node = FakeNode::new(1);
    let mainnet = [ton_at("http://ton")];
    refresh_balances_with(&fixture, &node, &mainnet, None, NOW)
        .0
        .expect("refreshes");
    let testnet = [ton_at("http://testnet.ton")];
    let report = refresh_balances_with(&fixture, &node, &testnet, None, LATER).0;
    assert_eq!(report.expect("refreshes").failed, ["TON"]);
    assert!(node.asked("ton_balances http://testnet").is_empty());
    node.down.set(true);
    let report = refresh_balances_with(&fixture, &node, &mainnet, None, LATER).0;
    assert_eq!(report.expect("refreshes").failed, ["TON"]);
    assert!(balances(&fixture, &ton[0].0).iter().all(|b| b.4 == NOW));
}

#[test]
fn ton_history_reads_the_wallet_feed_by_its_raw_address_and_stops_at_a_settled_entry() {
    let fixture = opened();
    let ton = wallets(&fixture, ChainKey::Ton, 1);
    let raw = TonAddress::parse(&ton[0].1).expect("stored").raw();
    let node = FakeNode::new(1);
    let sources = [ethereum("http://eth"), ton_at("http://ton")];
    let report = refresh_history_with(&fixture, &node, &sources, None, NOW).0;
    assert_eq!(report.expect("refreshes").written, 2);
    let rows = Transactions::new(database(&fixture))
        .for_wallet(&ton[0].0, 10, 0)
        .expect("reads");
    let row = rows
        .iter()
        .find(|r| r.hash == trace_of(&raw, 0))
        .expect("stored");
    assert_eq!(
        (
            row.chain_key.as_str(),
            row.asset.as_str(),
            row.amount_raw.as_str(),
            row.decimals
        ),
        ("ton", "TON", "1000000000", 9)
    );
    assert_eq!(
        (row.direction, row.status),
        (TxDirection::In, TxStatus::Confirmed)
    );
    assert_eq!(
        node.asked("ton_history"),
        [
            format!("ton_history http://ton {raw} 0"),
            format!("ton_history http://ton {raw} 1")
        ]
    );
    refresh_history_with(&fixture, &node, &sources, None, LATER)
        .0
        .expect("refreshes");
    assert_eq!(
        node.asked("ton_history").len(),
        3,
        "the second refresh reads one page"
    );
}

#[test]
fn a_silent_api_is_named_in_the_history_report() {
    let fixture = opened();
    wallets(&fixture, ChainKey::Ton, 1);
    let node = FakeNode::new(1);
    node.down.set(true);
    let report = refresh_history_with(&fixture, &node, &[ton_at("http://ton")], None, NOW).0;
    assert_eq!(report.expect("refreshes").failed, ["TON"]);
}
