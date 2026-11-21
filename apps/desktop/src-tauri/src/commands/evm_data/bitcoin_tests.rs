//! Bitcoin through the refresh of every network (N03, ADR 0054): a Bitcoin wallet is read from the Esplora source
//! into `balances` and `transactions` under the network key `bitcoin`, beside the EVM wallets; a silent Esplora is
//! named in the report and keeps the last data.

use super::balances::refresh_balances_with;
use super::fake_btc::{bitcoin_at, txid_of};
use super::fake_node::{FakeNode, LATER, NOW, ethereum};
use super::history::refresh_history_with;
use crate::commands::test_fixture::{Fixture, opened};
use crate::commands::{ChainKey, GenerateWallets, generate_with};
use crate::db::{Balances, Database, Transactions, TxDirection, TxStatus};
use crate::vault::VaultState;

fn wallets(fixture: &Fixture, chain: ChainKey, count: u32) -> Vec<String> {
    let request = GenerateWallets { chain, count };
    let created = fixture.call(|v| Ok(generate_with(v, &request))).0;
    let created = created.expect("call").expect("generates");
    created.into_iter().map(|w| w.id).collect()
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
fn a_bitcoin_wallet_gets_its_satoshi_from_the_esplora_beside_the_evm_wallets() {
    let fixture = opened();
    let evm = wallets(&fixture, ChainKey::Evm, 1);
    let btc = wallets(&fixture, ChainKey::Bitcoin, 2);
    let node = FakeNode::new(1);
    let sources = [ethereum("http://eth"), bitcoin_at("http://esplora")];
    let report = refresh_balances_with(&fixture, &node, &sources, None, NOW).0;
    let report = report.expect("refreshes");
    assert_eq!(report.failed, Vec::<String>::new());
    let row = |amount: &str| {
        (
            "bitcoin".to_owned(),
            "BTC".to_owned(),
            amount.to_owned(),
            8,
            NOW.to_owned(),
        )
    };
    assert_eq!(balances(&fixture, &btc[0]), [row("100000")]);
    assert_eq!(balances(&fixture, &btc[1]), [row("200000")]);
    assert!(balances(&fixture, &evm[0]).iter().all(|b| b.0 == "evm:1"));
    assert_eq!(
        node.asked("btc_balances"),
        ["btc_balances http://esplora 2"]
    );
    assert_eq!(node.asked("balances"), ["balances http://eth 1"]);
    assert!(node.asked("chainId http://esplora").is_empty());
}

#[test]
fn a_silent_esplora_is_named_and_keeps_the_last_bitcoin_balance() {
    let fixture = opened();
    let btc = wallets(&fixture, ChainKey::Bitcoin, 1);
    let node = FakeNode::new(1);
    let sources = [bitcoin_at("http://esplora")];
    refresh_balances_with(&fixture, &node, &sources, None, NOW)
        .0
        .expect("refreshes");
    node.down.set(true);
    let report = refresh_balances_with(&fixture, &node, &sources, Some(&btc), LATER).0;
    assert_eq!(report.expect("refreshes").failed, ["Bitcoin"]);
    assert_eq!(balances(&fixture, &btc[0])[0].4, NOW);
}

#[test]
fn bitcoin_history_is_stored_and_a_later_refresh_stops_at_a_settled_entry() {
    let fixture = opened();
    let btc = wallets(&fixture, ChainKey::Bitcoin, 1);
    let node = FakeNode::new(1);
    let sources = [ethereum("http://eth"), bitcoin_at("http://esplora")];
    let report = refresh_history_with(&fixture, &node, &sources, None, NOW).0;
    assert_eq!(report.expect("refreshes").written, 2);
    let rows = Transactions::new(database(&fixture))
        .for_wallet(&btc[0], 10, 0)
        .expect("reads");
    assert_eq!(rows.len(), 2);
    let newest = &rows[0];
    assert_eq!(
        (
            newest.chain_key.as_str(),
            newest.hash.as_str(),
            newest.asset.as_str(),
            newest.amount_raw.as_str()
        ),
        ("bitcoin", txid_of(0).as_str(), "BTC", "5000")
    );
    assert_eq!(
        (newest.direction, newest.status, newest.decimals),
        (TxDirection::In, TxStatus::Confirmed, 8)
    );
    assert!(
        node.asked("history").is_empty(),
        "no EVM wallet, no EVM feed"
    );
    refresh_history_with(&fixture, &node, &sources, None, LATER)
        .0
        .expect("refreshes");
    assert_eq!(
        node.asked("btc_history").len(),
        3,
        "the second refresh reads one page"
    );
}

#[test]
fn a_silent_esplora_is_named_in_the_history_report() {
    let fixture = opened();
    wallets(&fixture, ChainKey::Bitcoin, 1);
    let node = FakeNode::new(1);
    node.down.set(true);
    let report =
        refresh_history_with(&fixture, &node, &[bitcoin_at("http://esplora")], None, NOW).0;
    assert_eq!(report.expect("refreshes").failed, ["Bitcoin"]);
}
