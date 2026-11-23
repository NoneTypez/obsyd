//! «Pull via API» (E05, ADR 0063): each account with wallets waiting for an address is asked, with its own key,
//! for its deposit address in their network. A shared address is never used (criterion 2): when two wallets wait
//! on the same account and network, or the address belongs to another wallet, nobody gets it. A wallet without a
//! binding never gets the address of an account. One silent account does not stop the others.

use std::collections::HashMap;
use std::sync::Mutex;

use super::address_pull::{PullGate, pull_with};
use super::addresses::{AddressSource, list_addresses_with};
use super::addresses_tests::{EVM_A, account, wallet};
use super::manage_tests::{audit, database};
use super::*;
use crate::commands::test_fixture::{Fixture, opened};
use crate::db::{Binding, DepositAddresses, NewAddress};
use crate::signer::exchange::ExchangeId;

const EVM_B: &str = "0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359";
const EVM_C: &str = "0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB";

/// Answers by account; an account without an answer is silent. Records the questions.
struct Node {
    answers: HashMap<String, Option<&'static str>>,
    asked: Mutex<Vec<(String, String, String)>>,
}

impl ExchangeNode for Node {
    fn check_key(&self, _: ExchangeId, _: &str) -> Result<KeyPermissions, ExchangeError> {
        Err(ExchangeError::Refused)
    }

    fn balances(&self, _: ExchangeId, _: &str) -> Result<Vec<SpotBalance>, ExchangeError> {
        Err(ExchangeError::Refused)
    }

    fn deposit_address(
        &self,
        _: ExchangeId,
        account: &str,
        coin: &str,
        code: &str,
    ) -> Result<Option<FoundAddress>, ExchangeError> {
        self.asked.lock().expect("lock").push((
            account.to_owned(),
            coin.to_owned(),
            code.to_owned(),
        ));
        match self.answers.get(account) {
            Some(answer) => Ok(answer.map(|a| FoundAddress {
                address: a.to_owned(),
                memo: None,
            })),
            None => Err(ExchangeError::Unreachable),
        }
    }
}

fn bind(fixture: &Fixture, wallet: &str, account: &str, network: &str) {
    DepositAddresses::new(database(fixture))
        .bind(&Binding {
            wallet_id: wallet.into(),
            account_id: account.into(),
            network: network.into(),
        })
        .expect("binds");
}

struct Bench {
    fixture: Fixture,
    main: String,
    one: String,
    twins: String,
    taken: String,
    silent: String,
}

fn bench() -> Bench {
    let fixture = opened();
    let main = account(&fixture, "binance", None, "Main account");
    let [one, twins, taken, silent] = ["Farm 014", "Farm 040", "Farm 007", "Farm 051"]
        .map(|label| account(&fixture, "binance", Some(&main), label));
    let w = |n: u8, label: &str| {
        wallet(
            &fixture,
            "evm",
            &format!("0x00000000000000000000000000000000000a{n:04}"),
            label,
        )
    };
    bind(&fixture, &w(1, "Farm 014 · EVM"), &one, "evm:42161");
    bind(&fixture, &w(2, "Farm 040 · EVM"), &twins, "evm:1");
    bind(&fixture, &w(3, "Farm 043 · EVM"), &twins, "evm:1");
    let owner = w(4, "Farm 009 · EVM");
    DepositAddresses::new(database(&fixture))
        .set(
            &Binding {
                wallet_id: owner,
                account_id: main.clone(),
                network: "evm:1".into(),
            },
            &NewAddress {
                address: EVM_C.into(),
                memo: None,
                source: crate::db::AddressSource::Manual,
            },
        )
        .expect("sets");
    bind(&fixture, &w(5, "Farm 007 · EVM"), &taken, "evm:1");
    bind(&fixture, &w(6, "Farm 051 · EVM"), &silent, "evm:8453");
    w(7, "Pool 0412");
    Bench {
        fixture,
        main,
        one,
        twins,
        taken,
        silent,
    }
}

fn node(b: &Bench) -> Node {
    let answers = HashMap::from([
        (b.main.clone(), Some(EVM_B)),
        (b.one.clone(), Some(EVM_A)),
        (b.twins.clone(), Some(EVM_B)),
        (b.taken.clone(), Some(EVM_C)),
    ]);
    Node {
        answers,
        asked: Mutex::new(Vec::new()),
    }
}

/// Pulls Binance with the stand-in node; the report and the progress steps.
fn pull(b: &Bench) -> (super::address_pull::PullReport, Vec<(u32, u32)>) {
    let mut steps = Vec::new();
    let report = pull_with(
        &b.fixture,
        &node(b),
        &PullGate::default(),
        "binance",
        &mut |done, total| {
            steps.push((done, total));
        },
    )
    .0
    .expect("pulls");
    (report, steps)
}

#[test]
fn each_waiting_wallet_gets_only_an_address_of_its_own() {
    let b = bench();
    let (report, steps) = pull(&b);
    let counts = (
        report.checked,
        report.total,
        report.found,
        report.still_missing,
    );
    assert_eq!(counts, (4, 4, 1, 4));
    assert_eq!(report.failed, 1);
    assert_eq!(steps.last(), Some(&(4, 4)));
    let rows = list_addresses_with(&b.fixture, "binance")
        .0
        .expect("lists")
        .rows;
    let farm014 = rows
        .iter()
        .find(|r| r.wallet == "Farm 014 · EVM")
        .expect("row");
    assert_eq!(
        (farm014.address.as_deref(), farm014.source),
        (Some(EVM_A), Some(AddressSource::Api))
    );
    for label in [
        "Farm 040 · EVM",
        "Farm 043 · EVM",
        "Farm 007 · EVM",
        "Farm 051 · EVM",
    ] {
        let row = rows.iter().find(|r| r.wallet == label).expect("row");
        assert_eq!(row.address, None, "{label}");
    }
    assert!(
        rows.iter().all(|r| r.wallet != "Pool 0412"),
        "no binding, no address"
    );
    assert_eq!(
        rows.iter()
            .filter(|r| r.address.as_deref() == Some(EVM_B))
            .count(),
        0
    );
}

#[test]
fn the_exchange_is_asked_with_the_coin_and_ccxt_code_of_each_waiting_network() {
    let b = bench();
    let node = node(&b);
    pull_with(
        &b.fixture,
        &node,
        &PullGate::default(),
        "binance",
        &mut |_, _| {},
    )
    .0
    .expect("pulls");
    let asked = node.asked.lock().expect("lock").clone();
    assert!(asked.contains(&(b.one.clone(), "ETH".into(), "ARBONE".into())));
    assert!(asked.contains(&(b.silent.clone(), "ETH".into(), "BASE".into())));
    assert!(
        asked.iter().all(|(account, _, _)| account != &b.main),
        "the main account waits for nothing"
    );
    assert_eq!(
        audit(&b.fixture)[0],
        (
            "address_pull".to_owned(),
            "exchange=binance; accounts=4; found=1; missing=4; failed=1".to_owned()
        )
    );
}

#[test]
fn a_second_pull_waits_for_the_first() {
    let b = bench();
    let gate = PullGate::default();
    assert!(gate.try_enter());
    let busy = pull_with(&b.fixture, &node(&b), &gate, "binance", &mut |_, _| {}).0;
    assert_eq!(busy.err(), Some(ExchangeError::Busy));
    gate.leave();
    assert!(
        pull_with(&b.fixture, &node(&b), &gate, "binance", &mut |_, _| {})
            .0
            .is_ok()
    );
}

#[test]
fn nothing_waiting_asks_nobody() {
    let fixture = opened();
    account(&fixture, "bybit", None, "Main");
    let node = Node {
        answers: HashMap::new(),
        asked: Mutex::new(Vec::new()),
    };
    let report = pull_with(
        &fixture,
        &node,
        &PullGate::default(),
        "bybit",
        &mut |_, _| {},
    )
    .0
    .expect("pulls");
    assert_eq!(
        (report.total, report.found, report.still_missing),
        (0, 0, 0)
    );
    assert!(node.asked.lock().expect("lock").is_empty());
}
