//! Refreshing balances (N02, ADR 0038): every EVM wallet at every source, the native coin always, a token when
//! held; a source that fails keeps its last data; the chain id is checked first.

use super::balances::refresh_balances_with;
use super::fake_node::{FakeNode, LATER, NOW, ethereum, own_network};
use super::{DataError, RefreshReport};
use crate::commands::test_fixture::{Fixture, opened};
use crate::commands::{ChainKey, GenerateWallets, generate_with};
use crate::db::{Balance, Balances, Database};
use crate::vault::VaultState;

fn wallets(fixture: &Fixture, count: u32) -> Vec<String> {
    let request = GenerateWallets {
        chain: ChainKey::Evm,
        count,
    };
    let created = fixture
        .call(|v| Ok(generate_with(v, &request)))
        .0
        .expect("call")
        .expect("generates");
    created.into_iter().map(|w| w.id).collect()
}

fn database(fixture: &Fixture) -> Database {
    fixture
        .call(|v| Ok(matches!(v.status()?, VaultState::Unlocked).then(|| v.store_mut().database())))
        .0
        .expect("call")
        .expect("open")
}

fn stored(fixture: &Fixture, wallet_id: &str) -> Vec<Balance> {
    Balances::new(database(fixture))
        .for_wallet(wallet_id)
        .expect("reads")
}

#[test]
fn every_wallet_gets_its_coin_and_held_tokens_with_the_fetch_time() {
    let fixture = opened();
    let ids = wallets(&fixture, 2);
    let node = FakeNode::new(1);
    let sources = [ethereum("http://eth"), own_network("http://own")];
    let report = refresh_balances_with(&fixture, &node, &sources, None, NOW)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, Vec::<String>::new());
    let first = stored(&fixture, &ids[0]);
    let summary: Vec<_> = first
        .iter()
        .map(|b| {
            (
                b.chain_key.as_str(),
                b.asset.as_str(),
                b.amount_raw.as_str(),
            )
        })
        .collect();
    assert_eq!(
        summary,
        [
            ("evm:1", "ETH", "1"),
            ("evm:1", "USDC", "7"),
            ("evm:31337", "FICT", "1")
        ]
    );
    assert!(first.iter().all(|b| b.fetched_at == NOW));
    assert_eq!(first[1].decimals, 6);
    assert_eq!(stored(&fixture, &ids[1])[0].amount_raw, "2");
    assert_eq!(report.written, 6, "two wallets: ETH, USDC, FICT");
    // The sources are asked at the same time (D02): in any order.
    let mut asked = node.asked("chainId");
    asked.sort();
    assert_eq!(asked, ["chainId http://eth", "chainId http://own"]);
    assert_eq!(
        node.asked("balances http://own"),
        ["balances http://own 2"],
        "an own network: its coin"
    );
}

#[test]
fn a_failed_source_keeps_its_last_data_and_is_named() {
    let fixture = opened();
    let ids = wallets(&fixture, 1);
    let node = FakeNode::new(1);
    let sources = [ethereum("http://eth")];
    refresh_balances_with(&fixture, &node, &sources, None, NOW)
        .0
        .expect("refreshes");
    node.down.set(true);
    let report = refresh_balances_with(&fixture, &node, &sources, None, LATER)
        .0
        .expect("refreshes");
    assert_eq!(
        report,
        RefreshReport {
            written: 0,
            failed: vec!["Ethereum".to_owned()]
        }
    );
    let kept = stored(&fixture, &ids[0]);
    assert_eq!(kept.len(), 2);
    assert!(kept.iter().all(|b| b.fetched_at == NOW));
}

#[test]
fn a_source_of_another_chain_is_not_read() {
    let fixture = opened();
    let ids = wallets(&fixture, 1);
    let node = FakeNode::new(56);
    let report = refresh_balances_with(&fixture, &node, &[ethereum("http://eth")], None, NOW)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, ["Ethereum"]);
    assert!(node.asked("balances").is_empty());
    assert!(stored(&fixture, &ids[0]).is_empty());
}

#[test]
fn only_the_named_wallets_are_read_and_an_unknown_one_is_refused_before_the_network() {
    let fixture = opened();
    let ids = wallets(&fixture, 2);
    let node = FakeNode::new(1);
    let sources = [ethereum("http://eth")];
    let one = [ids[1].clone()];
    refresh_balances_with(&fixture, &node, &sources, Some(&one), NOW)
        .0
        .expect("refreshes");
    assert!(stored(&fixture, &ids[0]).is_empty());
    assert_eq!(stored(&fixture, &ids[1])[0].amount_raw, "1");
    let unknown = ["00000000-0000-0000-0000-000000000000".to_owned()];
    let refused = refresh_balances_with(&fixture, &node, &sources, Some(&unknown), NOW).0;
    assert_eq!(refused, Err(DataError::UnknownWallet));
    assert_eq!(node.asked("balances").len(), 1);
}

#[test]
fn many_wallets_are_read_two_hundred_at_a_time() {
    let fixture = opened();
    wallets(&fixture, 201);
    let node = FakeNode::new(1);
    refresh_balances_with(&fixture, &node, &[ethereum("http://eth")], None, NOW)
        .0
        .expect("refreshes");
    assert_eq!(
        node.asked("balances"),
        ["balances http://eth 200", "balances http://eth 1"]
    );
}

#[test]
fn a_locked_vault_refreshes_nothing() {
    let fixture = opened();
    fixture
        .call(|v| {
            v.lock();
            Ok(())
        })
        .0
        .expect("call");
    let node = FakeNode::new(1);
    let refused = refresh_balances_with(&fixture, &node, &[ethereum("http://eth")], None, NOW).0;
    assert_eq!(refused, Err(DataError::Locked));
    assert!(node.asked.borrow().is_empty());
}
