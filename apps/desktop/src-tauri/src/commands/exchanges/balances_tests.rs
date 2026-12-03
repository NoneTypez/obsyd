//! Refreshing exchange balances (E04, ADR 0062) with a stand-in node: every account is read and its assets stored,
//! the accounts of one exchange one after another, a failed account keeps its last data and marks its exchange.

use std::collections::HashMap;
use std::sync::Mutex;
use std::thread;
use std::time::Duration;

use zeroize::Zeroizing;

use super::*;
use crate::commands::test_fixture::{Fixture, opened};
use crate::db::ExchangeBalances;
use crate::signer::exchange::ExchangeId;

const NOW: &str = "2026-11-22T10:00:00Z";
const LATER: &str = "2026-11-22T10:05:00Z";

fn connect(fixture: &Fixture, exchange: &str, key: &str) -> String {
    connect_with(
        fixture,
        ConnectExchange {
            exchange: exchange.to_owned(),
            label: "Main".to_owned(),
            api_key: key.to_owned(),
            secret: Zeroizing::new("fictional-secret".to_owned()),
            passphrase: None,
        },
    )
    .0
    .expect("connects")
}

fn database(fixture: &Fixture) -> crate::db::Database {
    fixture
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("database")
}

/// Answers from a table by account; counts how many reads of one exchange run at once.
#[derive(Default)]
struct Node {
    answers: Mutex<HashMap<String, Result<Vec<SpotBalance>, ExchangeError>>>,
    running: Mutex<HashMap<&'static str, u32>>,
    most_at_once: Mutex<u32>,
}

impl Node {
    fn answer(&self, account: &str, answer: Result<Vec<SpotBalance>, ExchangeError>) {
        self.answers
            .lock()
            .expect("lock")
            .insert(account.to_owned(), answer);
    }
}

fn spot(asset: &str, free: &str, locked: &str) -> SpotBalance {
    SpotBalance {
        asset: asset.to_owned(),
        free: free.to_owned(),
        locked: locked.to_owned(),
    }
}

impl ExchangeNode for Node {
    fn check_key(&self, _: ExchangeId, _: &str) -> Result<KeyPermissions, ExchangeError> {
        Err(ExchangeError::Refused)
    }

    fn balances(
        &self,
        exchange: ExchangeId,
        account: &str,
    ) -> Result<Vec<SpotBalance>, ExchangeError> {
        {
            let mut running = self.running.lock().expect("lock");
            let now = running.entry(exchange.as_str()).or_default();
            *now += 1;
            let mut most = self.most_at_once.lock().expect("lock");
            *most = (*most).max(*now);
        }
        thread::sleep(Duration::from_millis(20));
        *self
            .running
            .lock()
            .expect("lock")
            .entry(exchange.as_str())
            .or_default() -= 1;
        self.answers
            .lock()
            .expect("lock")
            .get(account)
            .cloned()
            .unwrap_or(Ok(Vec::new()))
    }
}

fn symbols(fixture: &Fixture, account: &str) -> Vec<String> {
    ExchangeBalances::new(database(fixture))
        .of_account(account)
        .expect("reads")
        .holdings
        .into_iter()
        .map(|h| h.asset)
        .collect()
}

#[test]
fn every_account_is_read_and_its_assets_stored() {
    let fixture = opened();
    let binance = connect(&fixture, "binance", "key-1");
    let bybit = connect(&fixture, "bybit", "key-2");
    let node = Node::default();
    node.answer(
        &binance,
        Ok(vec![spot("btc", "0.5", "0"), spot("ETH", "0", "0")]),
    );
    node.answer(&bybit, Ok(vec![spot("USDT", "10.5", "1")]));
    let report = refresh_exchanges_with(&fixture, &node, None, NOW)
        .0
        .expect("refreshes");
    assert_eq!(report.written, 2);
    assert_eq!(report.read, [ExchangeId::Binance, ExchangeId::Bybit]);
    assert!(report.failed.is_empty());
    assert_eq!(symbols(&fixture, &binance), ["BTC"]);
    assert_eq!(symbols(&fixture, &bybit), ["USDT"]);
}

#[test]
fn the_accounts_of_one_exchange_are_read_one_after_another() {
    let fixture = opened();
    for n in 0..4 {
        connect(&fixture, "binance", &format!("key-{n}"));
    }
    let node = Node::default();
    let report = refresh_exchanges_with(&fixture, &node, None, NOW)
        .0
        .expect("refreshes");
    assert_eq!(report.read, [ExchangeId::Binance]);
    assert_eq!(*node.most_at_once.lock().expect("lock"), 1);
}

#[test]
fn a_failed_account_keeps_its_last_data_and_names_its_exchange() {
    let fixture = opened();
    let binance = connect(&fixture, "binance", "key-1");
    let gate = connect(&fixture, "gate", "key-2");
    let node = Node::default();
    node.answer(&binance, Ok(vec![spot("BTC", "1", "0")]));
    node.answer(&gate, Ok(vec![spot("ETH", "2", "0")]));
    refresh_exchanges_with(&fixture, &node, None, NOW)
        .0
        .expect("refreshes");
    node.answer(&gate, Err(ExchangeError::Unreachable));
    node.answer(&binance, Ok(vec![spot("BTC", "1", "not a number")]));
    let report = refresh_exchanges_with(&fixture, &node, None, LATER)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, [ExchangeId::Binance, ExchangeId::Gate]);
    let gate_now = ExchangeBalances::new(database(&fixture))
        .of_account(&gate)
        .expect("reads");
    assert_eq!(gate_now.read_at.as_deref(), Some(NOW));
    assert!(gate_now.down);
    assert_eq!(symbols(&fixture, &gate), ["ETH"]);
    assert_eq!(symbols(&fixture, &binance), ["BTC"]);
}

#[test]
fn an_exchange_that_refused_the_key_is_named_apart_from_a_silent_one() {
    let fixture = opened();
    let binance = connect(&fixture, "binance", "key-1");
    let gate = connect(&fixture, "gate", "key-2");
    let mexc = connect(&fixture, "mexc", "key-3");
    let node = Node::default();
    node.answer(&binance, Err(ExchangeError::Unreachable));
    node.answer(&gate, Err(ExchangeError::InvalidKey));
    node.answer(&mexc, Ok(vec![spot("BTC", "1", "0")]));
    let report = refresh_exchanges_with(&fixture, &node, None, NOW)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, [ExchangeId::Binance, ExchangeId::Gate]);
    assert_eq!(report.refused, [ExchangeId::Gate]);
}

#[test]
fn one_exchange_is_read_alone_when_named() {
    let fixture = opened();
    let binance = connect(&fixture, "binance", "key-1");
    connect(&fixture, "bybit", "key-2");
    let node = Node::default();
    node.answer(&binance, Ok(vec![spot("BTC", "1", "0")]));
    let report = refresh_exchanges_with(&fixture, &node, Some(ExchangeId::Binance.into()), NOW)
        .0
        .expect("refreshes");
    assert_eq!(report.read, [ExchangeId::Binance]);
}

#[test]
fn a_locked_vault_reads_nothing() {
    let fixture = opened();
    connect(&fixture, "binance", "key-1");
    fixture
        .call(|v| {
            v.lock();
            Ok(())
        })
        .0
        .expect("locks");
    let node = Node::default();
    assert_eq!(
        refresh_exchanges_with(&fixture, &node, None, NOW).0,
        Err(ExchangeError::Locked)
    );
}

#[test]
fn the_balances_tab_reads_the_stored_assets_of_one_account_with_their_time() {
    let fixture = opened();
    let binance = connect(&fixture, "binance", "key-1");
    let node = Node::default();
    node.answer(&binance, Ok(vec![spot("btc", "0.12345678", "0.001")]));
    refresh_exchanges_with(&fixture, &node, None, NOW)
        .0
        .expect("refreshes");
    let read = balances_with(&fixture, &binance).0.expect("reads");
    assert_eq!(read.updated_at.as_deref(), Some(NOW));
    assert_eq!(read.rows.len(), 1);
    let row = &read.rows[0];
    assert_eq!(row.asset, "BTC");
    assert_eq!((row.free.raw.as_str(), row.free.decimals), ("12345678", 8));
    assert_eq!((row.locked.raw.as_str(), row.locked.decimals), ("1", 3));
    assert_eq!((row.price.clone(), row.usd.clone()), (None, None));
    assert_eq!(
        balances_with(&fixture, "00000000-0000-4000-8000-000000000000").0,
        Err(ExchangeError::UnknownAccount)
    );
}
