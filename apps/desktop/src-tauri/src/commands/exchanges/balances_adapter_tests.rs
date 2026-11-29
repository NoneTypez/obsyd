//! Own exchanges in the refresh of exchange balances (E09b, ADR 0092): the accounts of an adapter's exchange are read
//! through the adapter after the core signed its reads; a silent or switched-off adapter keeps the last data and its
//! exchange reads «not responding», as a built-in one does.

use std::path::Path;
use std::sync::Mutex;

use serde_json::Value;

use super::adapter_tests::{HELD, NOW, bench, sidecar};
use super::*;
use crate::commands::VaultHandle;
use crate::db::ExchangeBalances;
use crate::signer::exchange::ExchangeId;

const AT: &str = "2026-11-29T10:00:00Z";
const LATER: &str = "2026-11-29T10:05:00Z";
const SILENT: &str = r#"{"outcome":"failed","code":"network","value":null}"#;
const OWN: &str = "adapter:adapter-sample";

/// The built-in exchanges refuse everything: only the adapter answers.
struct Builtins;

impl ExchangeNode for Builtins {
    fn check_key(&self, _: ExchangeId, _: &str) -> Result<KeyPermissions, ExchangeError> {
        Err(ExchangeError::Refused)
    }

    fn balances(&self, _: ExchangeId, _: &str) -> Result<Vec<SpotBalance>, ExchangeError> {
        Err(ExchangeError::Refused)
    }
}

fn refresh(vault: &VaultHandle, answer: &str, only: Option<Venue>) -> (ExchangeReport, Vec<Value>) {
    refresh_at(vault, answer, only, AT)
}

fn refresh_at(
    vault: &VaultHandle,
    answer: &str,
    only: Option<Venue>,
    at: &str,
) -> (ExchangeReport, Vec<Value>) {
    let calls = AdapterCalls::default();
    let seen = Mutex::new(Vec::new());
    let answer = serde_json::from_str(answer).expect("json");
    let report = {
        let ask = sidecar(vault, &calls, "/api/v1/key", answer, &seen);
        let side = AdapterSide {
            ask: &ask,
            root: Path::new("/fictional/plugins"),
            calls: &calls,
            now_ms: &|| NOW,
            via: None,
        };
        let node = WithAdapters {
            node: &Builtins,
            side,
        };
        refresh_exchanges_with(vault, &node, only, at).0
    };
    (report.expect("refreshes"), seen.into_inner().expect("lock"))
}

/// The stored assets: symbol, free raw digits and decimals.
fn held(vault: &VaultHandle, account: &str) -> Vec<(String, (String, u32))> {
    let (rows, _) = vault.call(|v| {
        let rows = ExchangeBalances::new(v.store_mut().database()).of_account(account);
        Ok(rows.expect("reads"))
    });
    let rows = rows.expect("open");
    rows.holdings
        .into_iter()
        .map(|row| (row.asset, row.free))
        .collect()
}

fn status_of(vault: &VaultHandle) -> ExchangeStatus {
    let list = list_with(vault).0.expect("lists");
    let row = list.rows.iter().find(|row| row.exchange == OWN);
    row.expect("the adapter's row").status
}

#[test]
fn an_adapter_s_accounts_are_read_and_stored_with_the_refresh() {
    let (vault, _, account) = bench(true);
    let (report, seen) = refresh(&vault, HELD, None);
    assert_eq!(
        report.adapters,
        vec![AdapterReport {
            exchange: OWN.to_owned(),
            name: "Sample".to_owned(),
            whole: true
        }]
    );
    assert_eq!(report.written, 2);
    assert_eq!(seen[0]["params"]["operation"], "balances");
    let mut assets = held(&vault, &account);
    assets.sort();
    assert_eq!(
        assets,
        vec![
            ("BTC".to_owned(), ("1".to_owned(), 8)),
            ("USDT".to_owned(), ("125".to_owned(), 1))
        ]
    );
    assert_eq!(status_of(&vault), ExchangeStatus::Ok);
}

#[test]
fn a_silent_adapter_keeps_the_last_data_and_reads_not_responding() {
    let (vault, _, account) = bench(true);
    let _ = refresh(&vault, HELD, None);
    let (report, _) = refresh_at(&vault, SILENT, None, LATER);
    assert!(!report.adapters[0].whole);
    assert_eq!(held(&vault, &account).len(), 2);
    assert_eq!(status_of(&vault), ExchangeStatus::Down);
}

#[test]
fn a_switched_off_adapter_is_not_asked_and_reads_not_responding() {
    let (vault, _, _) = bench(false);
    let (report, seen) = refresh(&vault, HELD, None);
    assert!(seen.is_empty());
    assert!(!report.adapters[0].whole);
    assert_eq!(status_of(&vault), ExchangeStatus::Down);
}

#[test]
fn a_refresh_of_one_exchange_reads_only_that_one() {
    let (vault, _, _) = bench(true);
    let (report, seen) = refresh(&vault, HELD, Some(Venue::Builtin(ExchangeId::Binance)));
    assert!(report.adapters.is_empty());
    assert!(seen.is_empty());
    let own = Venue::parse(OWN).expect("an adapter");
    let (report, seen) = refresh(&vault, HELD, Some(own));
    assert_eq!(report.adapters.len(), 1);
    assert_eq!(seen.len(), 1);
}

#[test]
fn without_adapters_in_the_node_an_own_exchange_is_marked_and_not_asked() {
    let (vault, _, _) = bench(true);
    let report = refresh_exchanges_with(&vault, &Builtins, None, AT)
        .0
        .expect("refreshes");
    assert!(!report.adapters[0].whole);
    assert_eq!(status_of(&vault), ExchangeStatus::Down);
}
