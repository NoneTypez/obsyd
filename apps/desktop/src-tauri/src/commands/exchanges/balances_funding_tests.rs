//! The funding account in a refresh (E10, ADR 0068): OKX and KuCoin are read twice, trading then funding, and both
//! reads are stored as one snapshot; a failure of either keeps the last data and marks the exchange. Other
//! exchanges are never asked for a funding account.

use std::collections::HashMap;
use std::sync::Mutex;

use zeroize::Zeroizing;

use super::*;
use crate::commands::test_fixture::{Fixture, opened};
use crate::db::ExchangeBalances;
use crate::signer::exchange::ExchangeId;

const NOW: &str = "2026-11-24T10:00:00Z";
const LATER: &str = "2026-11-24T10:05:00Z";

type Answer = Result<Vec<SpotBalance>, ExchangeError>;

#[derive(Default)]
struct Node {
    trading: Mutex<HashMap<String, Answer>>,
    funding: Mutex<HashMap<String, Answer>>,
    funding_asked: Mutex<Vec<ExchangeId>>,
}

fn spot(asset: &str, free: &str) -> SpotBalance {
    SpotBalance {
        asset: asset.to_owned(),
        free: free.to_owned(),
        locked: "0".to_owned(),
    }
}

impl ExchangeNode for Node {
    fn check_key(&self, _: ExchangeId, _: &str) -> Result<KeyPermissions, ExchangeError> {
        Err(ExchangeError::Refused)
    }

    fn balances(&self, _: ExchangeId, account: &str) -> Answer {
        let answers = self.trading.lock().expect("lock");
        answers.get(account).cloned().unwrap_or(Ok(Vec::new()))
    }

    fn funding(&self, exchange: ExchangeId, account: &str) -> Answer {
        self.funding_asked.lock().expect("lock").push(exchange);
        let answers = self.funding.lock().expect("lock");
        answers.get(account).cloned().unwrap_or(Ok(Vec::new()))
    }
}

fn connect(fixture: &Fixture, exchange: &str) -> String {
    let request = ConnectExchange {
        exchange: exchange.to_owned(),
        label: "Main".to_owned(),
        api_key: format!("key-{exchange}"),
        secret: Zeroizing::new("fictional-secret".to_owned()),
        passphrase: matches!(exchange, "okx" | "kucoin")
            .then(|| Zeroizing::new("fictional-passphrase".to_owned())),
    };
    connect_with(fixture, request).0.expect("connects")
}

fn free(fixture: &Fixture, account: &str, trading_only: bool) -> Vec<(String, String)> {
    let database = fixture
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("database");
    let balances = ExchangeBalances::new(database);
    let holdings = if trading_only {
        balances.trading_of(account)
    } else {
        balances.of_account(account)
    };
    holdings
        .expect("reads")
        .holdings
        .into_iter()
        .map(|h| (h.asset, format!("{}e-{}", h.free.0, h.free.1)))
        .collect()
}

#[test]
fn okx_and_kucoin_store_their_funding_account_with_the_trading_one() {
    let fixture = opened();
    let okx = connect(&fixture, "okx");
    let kucoin = connect(&fixture, "kucoin");
    let node = Node::default();
    node.trading
        .lock()
        .expect("lock")
        .insert(okx.clone(), Ok(vec![spot("ETH", "0.1")]));
    node.funding
        .lock()
        .expect("lock")
        .insert(okx.clone(), Ok(vec![spot("ETH", "0.5")]));
    node.funding
        .lock()
        .expect("lock")
        .insert(kucoin.clone(), Ok(vec![spot("USDC", "20")]));
    let report = refresh_exchanges_with(&fixture, &node, None, NOW)
        .0
        .expect("refreshes");
    assert_eq!(report.written, 3);
    assert!(report.failed.is_empty());
    assert_eq!(
        free(&fixture, &okx, false),
        [("ETH".to_owned(), "6e-1".to_owned())]
    );
    assert_eq!(
        free(&fixture, &okx, true),
        [("ETH".to_owned(), "1e-1".to_owned())]
    );
    assert_eq!(
        free(&fixture, &kucoin, false),
        [("USDC".to_owned(), "20e-0".to_owned())]
    );
}

#[test]
fn a_failed_funding_read_keeps_the_last_data_and_marks_the_exchange() {
    let fixture = opened();
    let okx = connect(&fixture, "okx");
    let node = Node::default();
    node.funding
        .lock()
        .expect("lock")
        .insert(okx.clone(), Ok(vec![spot("ETH", "0.5")]));
    refresh_exchanges_with(&fixture, &node, None, NOW)
        .0
        .expect("refreshes");
    node.trading
        .lock()
        .expect("lock")
        .insert(okx.clone(), Ok(vec![spot("BTC", "1")]));
    node.funding
        .lock()
        .expect("lock")
        .insert(okx.clone(), Err(ExchangeError::Unreachable));
    let report = refresh_exchanges_with(&fixture, &node, None, LATER)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, [ExchangeId::Okx]);
    assert_eq!(
        free(&fixture, &okx, false),
        [("ETH".to_owned(), "5e-1".to_owned())]
    );
}

#[test]
fn other_exchanges_are_never_asked_for_a_funding_account() {
    let fixture = opened();
    connect(&fixture, "binance");
    connect(&fixture, "okx");
    let node = Node::default();
    refresh_exchanges_with(&fixture, &node, None, NOW)
        .0
        .expect("refreshes");
    assert_eq!(*node.funding_asked.lock().expect("lock"), [ExchangeId::Okx]);
}
