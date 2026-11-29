//! A balance refresh reads the exchanges too (E04, ADR 0062): their assets are valued with the same prices, a silent
//! exchange is named in `failed` and keeps its last value; the exchange refresh of the window reads one exchange.

use zeroize::Zeroizing;

use super::fake_node::{FakeNode, LATER, NOW, ethereum};
use super::{refresh_all_with, refresh_exchange_values_with};
use crate::commands::test_fixture::{Fixture, opened};
use crate::commands::{
    ConnectExchange, ExchangeError, ExchangeNode, KeyPermissions, SpotBalance,
    connect_exchange_with as connect_with,
};
use crate::db::{ExchangeBalances, Usd};
use crate::signer::exchange::ExchangeId;
use std::sync::Mutex;

/// Every account holds 2 ETH, or does not answer while `down`.
struct Exchange {
    down: Mutex<bool>,
}

impl ExchangeNode for Exchange {
    fn check_key(&self, _: ExchangeId, _: &str) -> Result<KeyPermissions, ExchangeError> {
        Err(ExchangeError::Refused)
    }

    fn balances(&self, _: ExchangeId, _: &str) -> Result<Vec<SpotBalance>, ExchangeError> {
        if *self.down.lock().expect("lock") {
            return Err(ExchangeError::Unreachable);
        }
        Ok(vec![SpotBalance {
            asset: "ETH".to_owned(),
            free: "1.5".to_owned(),
            locked: "0.5".to_owned(),
        }])
    }
}

fn exchange(down: bool) -> Exchange {
    Exchange {
        down: Mutex::new(down),
    }
}

fn connect(fixture: &Fixture, name: &str) -> String {
    let request = ConnectExchange {
        exchange: name.to_owned(),
        label: "Main".to_owned(),
        api_key: format!("fictional-key-{name}"),
        secret: Zeroizing::new("fictional-secret".to_owned()),
        passphrase: None,
    };
    connect_with(fixture, request).0.expect("connects")
}

fn value(fixture: &Fixture, account: &str) -> Option<Usd> {
    let database = fixture
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("database");
    ExchangeBalances::new(database)
        .of_account(account)
        .expect("reads")
        .holdings
        .first()
        .and_then(|h| h.usd.clone())
}

/// 2 ETH × 1806.21098.
fn two_eth() -> Option<Usd> {
    Some(Usd {
        raw: "361242196".to_owned(),
        decimals: 5,
    })
}

#[test]
fn a_balance_refresh_reads_and_values_the_exchanges_too() {
    let fixture = opened();
    let account = connect(&fixture, "binance");
    let node = FakeNode::new(1);
    let (report, exchanges) = refresh_all_with(
        &fixture,
        &node,
        &exchange(false),
        &[ethereum("http://eth")],
        NOW,
    )
    .0
    .expect("refreshes");
    assert!(report.failed.is_empty());
    assert_eq!(exchanges.read, [ExchangeId::Binance]);
    assert_eq!(value(&fixture, &account), two_eth());
}

#[test]
fn a_silent_exchange_is_named_and_keeps_its_last_value() {
    let fixture = opened();
    let account = connect(&fixture, "bybit");
    let node = FakeNode::new(1);
    let sources = [ethereum("http://eth")];
    refresh_all_with(&fixture, &node, &exchange(false), &sources, NOW)
        .0
        .expect("refreshes");
    let (report, exchanges) = refresh_all_with(&fixture, &node, &exchange(true), &sources, LATER)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, ["Bybit"]);
    assert_eq!(exchanges.failed, [ExchangeId::Bybit]);
    assert_eq!(value(&fixture, &account), two_eth());
}

#[test]
fn the_exchange_refresh_reads_one_exchange_and_values_it() {
    let fixture = opened();
    let binance = connect(&fixture, "binance");
    let okx_like = connect(&fixture, "gate");
    let node = FakeNode::new(1);
    let (report, exchanges) = refresh_exchange_values_with(
        &fixture,
        &node,
        &exchange(false),
        Some(ExchangeId::Binance.into()),
        NOW,
    )
    .0
    .expect("refreshes");
    assert!(report.failed.is_empty());
    assert_eq!(exchanges.read, [ExchangeId::Binance]);
    assert_eq!(value(&fixture, &binance), two_eth());
    assert_eq!(value(&fixture, &okx_like), None);
}
