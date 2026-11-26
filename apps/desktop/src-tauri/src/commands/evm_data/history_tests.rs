//! Refreshing history (N02, ADR 0038): both feeds of every wallet page by page, without duplicates; a later
//! refresh stops at a settled hash; at most 20 pages a feed; a failed explorer keeps what was stored.

use super::fake_node::{FakeNode, NOW, OWN_RPC, ethereum, own_network};
use super::history::{MAX_PAGES, refresh_history_with};
use super::{DataError, RefreshReport};
use crate::commands::test_fixture::{Fixture, opened};
use crate::commands::{ChainKey, GenerateWallets, generate_with};
use crate::db::{Transaction, Transactions, TxDirection};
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

fn stored(fixture: &Fixture, wallet_id: &str) -> Vec<Transaction> {
    let database = fixture
        .call(|v| Ok(matches!(v.status()?, VaultState::Unlocked).then(|| v.store_mut().database())))
        .0
        .expect("call")
        .expect("open");
    Transactions::new(database)
        .for_wallet(wallet_id, 100, 0)
        .expect("reads")
}

#[test]
fn both_feeds_of_every_wallet_are_read_page_by_page() {
    let fixture = opened();
    let ids = wallets(&fixture, 2);
    let node = FakeNode::new(1);
    let report = refresh_history_with(&fixture, &node, &[ethereum("http://eth")], None, NOW)
        .0
        .expect("refreshes");
    assert_eq!(
        report,
        RefreshReport {
            written: 8,
            failed: Vec::new()
        }
    );
    let rows = stored(&fixture, &ids[0]);
    assert_eq!(
        rows.len(),
        4,
        "two pages of transactions and two of transfers"
    );
    assert!(
        rows.iter()
            .any(|r| r.asset == "USDC" && r.direction == TxDirection::In)
    );
    assert!(rows.iter().all(|r| r.chain_key == "evm:1"));
    let asked = node.asked("history");
    assert_eq!(asked.len(), 8);
    assert_eq!(asked[0], "history https://explorer.example Transactions 0");
    assert_eq!(asked[1], "history https://explorer.example Transactions 1");
    assert_eq!(
        asked[2],
        "history https://explorer.example TokenTransfers 0"
    );
}

#[test]
fn a_later_refresh_stops_at_a_settled_hash_and_stores_nothing_twice() {
    let fixture = opened();
    let ids = wallets(&fixture, 1);
    let node = FakeNode::new(1);
    let sources = [ethereum("http://eth")];
    refresh_history_with(&fixture, &node, &sources, None, NOW)
        .0
        .expect("refreshes");
    node.asked.borrow_mut().clear();
    refresh_history_with(&fixture, &node, &sources, None, NOW)
        .0
        .expect("refreshes");
    assert_eq!(
        node.asked("history"),
        [
            "history https://explorer.example Transactions 0",
            "history https://explorer.example TokenTransfers 0"
        ]
    );
    assert_eq!(stored(&fixture, &ids[0]).len(), 4);
}

#[test]
fn a_feed_is_read_at_most_twenty_pages_deep() {
    let fixture = opened();
    wallets(&fixture, 1);
    let mut node = FakeNode::new(1);
    node.pages = usize::MAX;
    refresh_history_with(&fixture, &node, &[ethereum("http://eth")], None, NOW)
        .0
        .expect("refreshes");
    assert_eq!(MAX_PAGES, 20);
    assert_eq!(node.asked("history").len(), 2 * MAX_PAGES);
}

#[test]
fn a_failed_explorer_keeps_the_stored_history_and_is_asked_no_more() {
    let fixture = opened();
    let ids = wallets(&fixture, 3);
    let node = FakeNode::new(1);
    let sources = [ethereum("http://eth")];
    refresh_history_with(&fixture, &node, &sources, None, NOW)
        .0
        .expect("refreshes");
    node.down.set(true);
    node.asked.borrow_mut().clear();
    let report = refresh_history_with(&fixture, &node, &sources, None, NOW)
        .0
        .expect("refreshes");
    assert_eq!(
        report,
        RefreshReport {
            written: 0,
            failed: vec!["Ethereum".to_owned()]
        }
    );
    assert_eq!(
        node.asked("history").len(),
        1,
        "the first failure ends the source"
    );
    assert_eq!(stored(&fixture, &ids[2]).len(), 4);
}

#[test]
fn a_network_without_an_explorer_has_no_history_and_is_not_a_failure() {
    let fixture = opened();
    wallets(&fixture, 1);
    let node = FakeNode::new(1);
    let report = refresh_history_with(&fixture, &node, &[own_network(OWN_RPC)], None, NOW)
        .0
        .expect("refreshes");
    assert_eq!(
        report,
        RefreshReport {
            written: 0,
            failed: Vec::new()
        }
    );
    assert!(node.asked.borrow().is_empty());
}

#[test]
fn an_unknown_wallet_is_refused_before_the_network() {
    let fixture = opened();
    let node = FakeNode::new(1);
    let unknown = ["00000000-0000-0000-0000-000000000000".to_owned()];
    let refused = refresh_history_with(
        &fixture,
        &node,
        &[ethereum("http://eth")],
        Some(&unknown),
        NOW,
    )
    .0;
    assert_eq!(refused, Err(DataError::UnknownWallet));
    assert!(node.asked.borrow().is_empty());
}

#[test]
fn rows_written_before_a_failure_count_in_the_report() {
    let fixture = opened();
    wallets(&fixture, 2);
    let mut halfway = FakeNode::new(1);
    halfway.fail_after = Some(5);
    let report = refresh_history_with(&fixture, &halfway, &[ethereum("http://eth")], None, NOW)
        .0
        .expect("refreshes");
    assert_eq!(halfway.asked("history").len(), 6);
    assert_eq!(
        report,
        RefreshReport {
            written: 5,
            failed: vec!["Ethereum".to_owned()]
        }
    );
}

#[test]
fn new_rows_are_valued_with_the_cached_prices_of_the_last_day() {
    let fixture = opened();
    let ids = wallets(&fixture, 1);
    let database = fixture
        .call(|v| Ok(matches!(v.status()?, VaultState::Unlocked).then(|| v.store_mut().database())))
        .0
        .expect("call")
        .expect("open");
    let price = |asset: &str| crate::db::PriceUpdate {
        asset: asset.to_owned(),
        usd_raw: "2".to_owned(),
        usd_decimals: 0,
        change_24h_bp: None,
    };
    crate::db::Prices::new(database.clone())
        .write(&[price("ETH"), price("USDC")], NOW)
        .expect("writes prices");
    refresh_history_with(
        &fixture,
        &FakeNode::new(1),
        &[ethereum("http://eth")],
        None,
        NOW,
    )
    .0
    .expect("refreshes");
    let (valued, rows): (u32, u32) = database
        .with(|conn| {
            Ok(conn.query_row(
                "SELECT count(usd_raw), count(*) FROM transactions WHERE wallet_id = ?1",
                [&ids[0]],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )?)
        })
        .expect("counts");
    assert_eq!((valued, rows), (4, 4));
}
