//! N05 criteria 1, 3 and 3a (ADR 0056) on recorded answers: a TON secret key line becomes a TON wallet with the
//! address of its W5R1 contract, the real sidecar reads its TON, its USDT, its history and the prices from one local
//! server that answers only with the files in `packages/sidecar/test/fixtures` (`ton-data`, `prices`), and the core
//! stores them in the common tables under the network key `ton`. Then the network drops: nothing is erased and TON
//! is named. The key never reaches the sidecar. No public network; the ignored test asks the public API by hand.

mod common;

use common::evm::{node_of, opened_vault, tapped_sidecar};
use common::evm_data::redirected;
use common::ton_data::{TonServer, answers};
use common::{Scratch, contains};
use obsyd_core::commands::{
    NetMonitor, PortfolioNode, Source, SourceKind, VaultHandle, import_evm_lines_with,
    refresh_history_with, refresh_portfolio_with, resolve_sources,
};
use obsyd_core::db::{Balances, Database, Portfolio, Transactions, TxDirection, TxStatus, Wallets};
use serde_json::Value;

const T1: &str = "2026-11-22T12:00:00Z";
const T2: &str = "2026-11-22T13:00:00Z";

/// The recorded jetton outside the list, by its bounceable master (N09).
const FOUND_JETTON: &str = "EQBeXl5eXl5eXl5eXl5eXl5eXl5eXl5eXl5eXl5eXl5eXlEW";

fn vector(name: &str) -> String {
    let vectors: Value =
        serde_json::from_str(include_str!("../src/signer/ton/vectors.json")).expect("json");
    vectors["rfc8032"][0][name].as_str().expect(name).to_owned()
}

fn database(vault: &VaultHandle) -> Database {
    vault
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("open")
}

fn ton_at(api_url: &str) -> Source {
    Source {
        name: "TON".to_owned(),
        chain_id: 0,
        rpc_url: api_url.to_owned(),
        symbol: "TON".to_owned(),
        history_url: Some(api_url.to_owned()),
        last_data: None,
        kind: SourceKind::Ton,
    }
}

/// Imports the RFC 8032 test key 1 from its 128-hex line; returns the wallet id.
fn import_key_one(vault: &VaultHandle) -> String {
    let line = vector("secretKey");
    let report = vault
        .call(|v| Ok(import_evm_lines_with(v, &[line.as_str()])))
        .0;
    let mut report = report.expect("runs").expect("imports");
    let wallet = report.accepted.remove(0);
    assert_eq!(wallet.address, vector("address"));
    let raw = answers()["wallet"].as_str().expect("wallet").to_lowercase();
    assert_eq!(raw, format!("0:{}", vector("account")));
    wallet.id
}

fn balances(db: &Database, wallet: &str) -> Vec<(String, String, String, u32, String)> {
    let rows = Balances::new(db.clone()).for_wallet(wallet).expect("reads");
    let mut rows: Vec<_> = rows
        .into_iter()
        .map(|b| (b.chain_key, b.asset, b.amount_raw, b.decimals, b.fetched_at))
        .collect();
    rows.sort();
    rows
}

fn import_id(db: &Database) -> String {
    let wallets = Wallets::new(db.clone()).list().expect("lists");
    wallets[0].id.clone()
}

/// An exact decimal from digits and a scale, trailing zeros dropped: `33.7525`.
fn decimal(raw: &str, decimals: u32) -> String {
    let digits = format!("{raw:0>width$}", width = decimals as usize + 1);
    let (whole, fraction) = digits.split_at(digits.len() - decimals as usize);
    let fraction = fraction.trim_end_matches('0');
    if fraction.is_empty() {
        whole.to_owned()
    } else {
        format!("{whole}.{fraction}")
    }
}

/// Balances, prices and the portfolio value of the recorded wallet.
fn reads_the_balances(vault: &VaultHandle, node: &dyn PortfolioNode, source: &Source) {
    let report = refresh_portfolio_with(vault, node, std::slice::from_ref(source), None, T1)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, Vec::<String>::new());
    let db = database(vault);
    let wallet = import_id(&db);
    let row = |asset: &str, amount: &str, decimals: u32| {
        let at = T1.to_owned();
        (
            "ton".to_owned(),
            asset.to_owned(),
            amount.to_owned(),
            decimals,
            at,
        )
    };
    assert_eq!(
        balances(&db, &wallet),
        [
            row(FOUND_JETTON, "7000000000", 9),
            row("TON", "3500000000", 9),
            row("USDT", "25000000", 6)
        ],
        "a jetton outside the list is found (N09)"
    );
    // The found jetton is shown under the symbol of its metadata (N09).
    assert_eq!(
        common::tokens::shown(&db, &wallet),
        [
            (FOUND_JETTON.to_owned(), Some("TJET".to_owned()), true),
            ("TON".to_owned(), None, true),
            ("USDT".to_owned(), None, true)
        ]
    );
    // 3.5 TON × 2.5 $ + 25 USDT × 1.0001 $ + 7 TJET × 0.1 $.
    let totals = Portfolio::new(db).totals().expect("reads");
    let (network, value) = &totals.by_network[0];
    assert_eq!(network, "ton");
    assert_eq!(decimal(&value.raw, value.decimals), "34.4525");
}

/// The stored history of the recorded wallet: two pages of the actions feed, one row per asset of a trace.
fn reads_the_history(vault: &VaultHandle, node: &dyn PortfolioNode, source: &Source) {
    let report = refresh_history_with(vault, node, std::slice::from_ref(source), None, T1)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, Vec::<String>::new());
    let db = database(vault);
    let rows = Transactions::new(db.clone())
        .for_wallet(&import_id(&db), 100, 0)
        .expect("reads");
    assert_eq!(rows.len(), 6, "five traces, one with TON and a jetton");
    let sent = rows
        .iter()
        .find(|r| {
            r.asset == "TON" && r.direction == TxDirection::Out && r.amount_raw == "1500000000"
        })
        .expect("the TON sent");
    let fee = sent.fee.clone().expect("the wallet paid");
    assert_eq!((fee.raw.as_str(), fee.decimals), ("2500000", 9));
    assert_eq!(sent.hash, "33".repeat(32));
    let usdt = rows
        .iter()
        .find(|r| r.asset == "USDT")
        .expect("the USDT received");
    assert_eq!(
        (usdt.amount_raw.as_str(), usdt.decimals, usdt.direction),
        ("10000000", 6, TxDirection::In)
    );
    let jetton = rows
        .iter()
        .find(|r| r.asset.starts_with("EQ"))
        .expect("the unlisted jetton by its bounceable master");
    assert_eq!((jetton.amount_raw.as_str(), jetton.decimals), ("5000", 6));
    assert!(
        rows.iter()
            .any(|r| r.status == TxStatus::Failed && r.amount_raw == "0")
    );
    assert!(
        rows.iter().any(|r| r.amount_raw == "40000000000"),
        "the second page"
    );
    assert!(rows.iter().all(|r| r.chain_key == "ton"));
}

#[test]
fn a_secret_key_wallet_is_read_from_recorded_answers_and_keeps_its_data_offline() {
    let scratch = Scratch::new();
    let vault = opened_vault(&scratch);
    let wallet = import_key_one(&vault);
    let server = TonServer::start();
    let (sidecar, tap) = tapped_sidecar();
    let node = redirected(&sidecar, &server.root);
    let source = ton_at(&server.api);

    let status = NetMonitor::default()
        .run_round(std::slice::from_ref(&source), &node_of(&sidecar), T1)
        .expect("changes");
    assert!(
        status.networks[0].up,
        "the API reports the mainnet global id"
    );
    reads_the_balances(&vault, &node, &source);
    reads_the_history(&vault, &node, &source);

    server.silence();
    let report = refresh_portfolio_with(&vault, &node, std::slice::from_ref(&source), None, T2)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, ["TON"]);
    let kept = balances(&database(&vault), &wallet);
    assert!(kept.iter().all(|row| row.4 == T1), "the last balances stay");

    let traffic = tap.lock().expect("lock").clone();
    for secret in [vector("secretKey"), vector("secret")] {
        assert!(
            !contains(&traffic, secret.as_bytes()),
            "the key never reaches the sidecar"
        );
        assert!(
            server
                .seen()
                .iter()
                .all(|request| !request.contains(&secret))
        );
    }
}

/// By hand: `cargo test -p obsyd-core --test ton_data_flow -- --ignored` asks toncenter and DefiLlama about the W5R1
/// wallet of the RFC 8032 test key 1.
#[test]
#[ignore = "asks the public network"]
fn the_public_api_answers_the_default_ton_source() {
    let scratch = Scratch::new();
    let vault = opened_vault(&scratch);
    import_key_one(&vault);
    let (sidecar, _) = tapped_sidecar();
    let node = node_of(&sidecar);
    let sources: Vec<Source> = resolve_sources(None)
        .into_iter()
        .filter(|s| s.kind == SourceKind::Ton)
        .collect();
    let status = NetMonitor::default()
        .run_round(&sources, &node, T1)
        .expect("changes");
    assert!(status.networks[0].up, "the public API is mainnet");
    let report = refresh_portfolio_with(&vault, &node, &sources, None, T1)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, Vec::<String>::new());
    let report = refresh_history_with(&vault, &node, &sources, None, T1)
        .0
        .expect("refreshes");
    println!("{report:?}");
    assert_eq!(report.failed, Vec::<String>::new());
}
