//! A balance refresh values the portfolio (D01, ADR 0039): prices after balances, every balance valued exactly,
//! a snapshot per valued network and in total; a silent price source keeps the last prices and is named; when no
//! balance source answers, prices are not asked and no snapshot is written.

use super::fake_node::{FakeNode, LATER, NOW, ethereum};
use super::{RefreshReport, refresh_portfolio_with};
use crate::commands::test_fixture::{Fixture, opened};
use crate::commands::{ChainKey, GenerateWallets, generate_with};
use crate::db::{Database, Portfolio, Prices, Usd};
use crate::vault::VaultState;

fn one_wallet(fixture: &Fixture) -> String {
    let request = GenerateWallets {
        chain: ChainKey::Evm,
        count: 1,
    };
    let created = fixture
        .call(|v| Ok(generate_with(v, &request)))
        .0
        .expect("call")
        .expect("generates");
    created[0].id.clone()
}

fn database(fixture: &Fixture) -> Database {
    fixture
        .call(|v| Ok(matches!(v.status()?, VaultState::Unlocked).then(|| v.store_mut().database())))
        .0
        .expect("call")
        .expect("open")
}

fn usd(raw: &str, decimals: u32) -> Usd {
    Usd {
        raw: raw.to_owned(),
        decimals,
    }
}

/// The fake wallet holds 1 wei and 7 units of USDC: 1e-18 × 1806.21098 + 7e-6 × 0.9998889110000001.
const TOTAL: (&str, u32) = ("699922237880621168", 23);

#[test]
fn a_refresh_values_every_balance_and_writes_a_snapshot() {
    let fixture = opened();
    let id = one_wallet(&fixture);
    let node = FakeNode::new(1);
    let report = refresh_portfolio_with(&fixture, &node, &[ethereum("http://eth")], None, NOW)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, Vec::<String>::new());
    let portfolio = Portfolio::new(database(&fixture));
    let values = portfolio.values_of(&id).expect("reads");
    assert_eq!(values[0].2, Some(usd("180621098", 23)), "1 wei of ETH");
    assert_eq!(
        values[1].2,
        Some(usd("69992223770000007", 22)),
        "7 units of USDC"
    );
    let total = portfolio.snapshots(None, 10).expect("reads");
    assert_eq!(total.len(), 1);
    assert_eq!(
        (total[0].usd.clone(), total[0].ts.as_str()),
        (usd(TOTAL.0, TOTAL.1), NOW)
    );
    assert_eq!(
        portfolio.snapshots(Some("evm:1"), 10).expect("reads").len(),
        1
    );
}

#[test]
fn a_silent_price_source_is_named_and_the_last_prices_keep_valuing() {
    let fixture = opened();
    one_wallet(&fixture);
    let node = FakeNode::new(1);
    let sources = [ethereum("http://eth")];
    refresh_portfolio_with(&fixture, &node, &sources, None, NOW)
        .0
        .expect("refreshes");
    node.prices.down.set(true);
    let report = refresh_portfolio_with(&fixture, &node, &sources, None, LATER)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, ["DefiLlama"]);
    let db = database(&fixture);
    let prices = Prices::new(db.clone()).all().expect("reads");
    assert!(
        prices.iter().all(|p| p.fetched_at == NOW),
        "the last prices stay"
    );
    let snapshots = Portfolio::new(db).snapshots(None, 10).expect("reads");
    assert_eq!(snapshots.len(), 2);
    assert_eq!(
        (snapshots[0].usd.clone(), snapshots[0].ts.as_str()),
        (usd(TOTAL.0, TOTAL.1), LATER)
    );
}

#[test]
fn without_any_price_nothing_is_valued_and_no_snapshot_is_written() {
    let fixture = opened();
    one_wallet(&fixture);
    let node = FakeNode::new(1);
    node.prices.down.set(true);
    let report = refresh_portfolio_with(&fixture, &node, &[ethereum("http://eth")], None, NOW)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, ["DefiLlama"]);
    let portfolio = Portfolio::new(database(&fixture));
    assert_eq!(portfolio.totals().expect("reads").total, None);
    assert!(portfolio.snapshots(None, 10).expect("reads").is_empty());
}

#[test]
fn when_no_balance_source_answers_prices_are_not_asked_and_no_snapshot_is_written() {
    let fixture = opened();
    one_wallet(&fixture);
    let node = FakeNode::new(1);
    node.down.set(true);
    let report = refresh_portfolio_with(&fixture, &node, &[ethereum("http://eth")], None, NOW)
        .0
        .expect("refreshes");
    assert_eq!(
        report,
        RefreshReport {
            written: 0,
            failed: vec!["Ethereum".to_owned()]
        }
    );
    assert!(node.prices.asked.borrow().is_empty());
    assert!(
        Portfolio::new(database(&fixture))
            .snapshots(None, 10)
            .expect("reads")
            .is_empty()
    );
}
