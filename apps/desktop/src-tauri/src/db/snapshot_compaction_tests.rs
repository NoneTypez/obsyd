//! Snapshots older than a day keep the last one of each hour per series (D03, ADR 0049, Q62): the chart's finest
//! bucket past a day is six hours, so nothing it draws is lost, and the history is kept for good, hourly.

use super::test_support::{add_secret, memory_database};
use super::{
    BalanceUpdate, Balances, Database, NewWallet, Portfolio, PriceUpdate, Prices, WalletOrigin,
    Wallets,
};
use crate::commands::iso_utc;

/// 2026-11-21T12:00:00Z.
const NOW_MS: u64 = 1_795_262_400_000;

fn at(minutes_ago: u64) -> String {
    iso_utc(NOW_MS - minutes_ago * 60_000)
}

/// One wallet holding 1 ETH at $2.
fn valued(database: &Database) {
    let wallet = Wallets::new(database.clone())
        .insert(NewWallet {
            profile_id: None,
            chain_key: "evm".to_owned(),
            address: "0x00000000000000000000000000000000000000a1".to_owned(),
            secret_id: add_secret(database),
            origin: WalletOrigin::Generated,
            label: String::new(),
        })
        .expect("adds a wallet");
    let row = BalanceUpdate {
        wallet_id: wallet,
        chain_key: "evm:1".to_owned(),
        asset: "ETH".to_owned(),
        amount_raw: "1".to_owned(),
        decimals: 0,
        keep_zero: true,
    };
    Balances::new(database.clone())
        .write(&[row], &at(0))
        .expect("writes");
    let price = PriceUpdate {
        asset: "ETH".to_owned(),
        usd_raw: "2".to_owned(),
        usd_decimals: 0,
        change_24h_bp: None,
    };
    Prices::new(database.clone())
        .write(&[price], &at(0))
        .expect("prices");
    Portfolio::new(database.clone())
        .revalue(&[("evm:1".to_owned(), "ETH".to_owned())])
        .expect("values");
}

fn snap(database: &Database, chain: Option<&str>, ts: &str) {
    database
        .with(|conn| {
            conn.execute(
                "INSERT INTO portfolio_snapshots (id, chain_key, usd_raw, usd_decimals, ts) \
                 VALUES (?1, ?2, '1', 0, ?3)",
                (super::new_id(), chain, ts),
            )?;
            Ok(())
        })
        .expect("inserts");
}

fn times(database: &Database, chain: Option<&str>) -> Vec<String> {
    let mut list: Vec<String> = Portfolio::new(database.clone())
        .snapshots(chain, 1000)
        .expect("reads")
        .into_iter()
        .map(|snapshot| snapshot.ts)
        .collect();
    list.reverse();
    list
}

#[test]
fn a_write_keeps_the_last_snapshot_of_each_hour_past_a_day_and_every_newer_one() {
    let database = memory_database();
    valued(&database);
    // Every five minutes from 30 h ago (Nov 20 06:00) to 23 h ago (Nov 20 13:00).
    for minutes_ago in (1380..=1800).step_by(5) {
        snap(&database, Some("evm:1"), &at(minutes_ago));
        snap(&database, None, &at(minutes_ago));
    }
    let written = Portfolio::new(database.clone())
        .write_snapshot(&at(0))
        .expect("writes");
    assert_eq!(written, 2);
    for chain in [Some("evm:1"), None] {
        let kept = times(&database, chain);
        let hourly: Vec<String> = (6..=11)
            .map(|hour| format!("2026-11-20T{hour:02}:55:00Z"))
            .collect();
        let newer: Vec<String> = (1380..=1440).rev().step_by(5).map(at).collect();
        let expected: Vec<String> = hourly.into_iter().chain(newer).chain([at(0)]).collect();
        assert_eq!(kept, expected, "series {chain:?}");
    }
}

#[test]
fn nothing_valued_writes_and_compacts_nothing() {
    let database = memory_database();
    snap(&database, None, &at(1800));
    snap(&database, None, &at(1795));
    let written = Portfolio::new(database.clone())
        .write_snapshot(&at(0))
        .expect("writes");
    assert_eq!(written, 0);
    assert_eq!(times(&database, None).len(), 2);
}
