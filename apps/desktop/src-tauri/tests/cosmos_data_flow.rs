//! N06 criteria 1, 3 and 3a (ADR 0057) on recorded answers: a `cosmos:` key line becomes a Cosmos wallet with its
//! account address, the real sidecar reads its ATOM, both history feeds and the price from one local server that
//! answers only with the files in `packages/sidecar/test/fixtures` (`cosmos-data`, `prices`), and the core stores them
//! in the common tables under the network key `cosmos`. Then the network drops: nothing is erased and the Cosmos Hub
//! is named. The key never reaches the sidecar. No public network; the ignored test asks the public node by hand.

mod common;

use common::cosmos_data::{CosmosServer, answers};
use common::evm::{node_of, opened_vault, tapped_sidecar};
use common::evm_data::redirected;
use common::{Scratch, contains};
use obsyd_core::commands::{
    NetMonitor, PortfolioNode, Source, SourceKind, VaultHandle, import_evm_lines_with,
    refresh_history_with, refresh_portfolio_with, resolve_sources,
};
use obsyd_core::db::{Balances, Database, Portfolio, Transactions, TxDirection, TxStatus};
use serde_json::Value;

const T1: &str = "2026-11-22T12:00:00Z";
const T2: &str = "2026-11-22T13:00:00Z";

fn vector(name: &str) -> String {
    let vectors: Value =
        serde_json::from_str(include_str!("../src/signer/cosmos/vectors.json")).expect("json");
    vectors["accounts"][0][name]
        .as_str()
        .expect(name)
        .to_owned()
}

fn database(vault: &VaultHandle) -> Database {
    vault
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("open")
}

fn cosmos_at(api_url: &str) -> Source {
    Source {
        name: "Cosmos Hub".to_owned(),
        chain_id: 0,
        rpc_url: api_url.to_owned(),
        symbol: "ATOM".to_owned(),
        history_url: Some(api_url.to_owned()),
        last_data: None,
        kind: SourceKind::Cosmos,
    }
}

/// Imports the first key of the test mnemonic from its `cosmos:` line; returns the wallet id.
fn import_key(vault: &VaultHandle) -> String {
    let line = format!("cosmos:{}", vector("key"));
    let report = vault
        .call(|v| Ok(import_evm_lines_with(v, &[line.as_str()])))
        .0;
    let mut report = report.expect("runs").expect("imports");
    let wallet = report.accepted.remove(0);
    assert_eq!(wallet.address, vector("address"));
    assert_eq!(
        answers()["wallet"].as_str(),
        Some(vector("address").as_str())
    );
    wallet.id
}

fn balances(db: &Database, wallet: &str) -> Vec<(String, String, String, u32, String)> {
    let rows = Balances::new(db.clone()).for_wallet(wallet).expect("reads");
    rows.into_iter()
        .map(|b| (b.chain_key, b.asset, b.amount_raw, b.decimals, b.fetched_at))
        .collect()
}

/// An exact decimal from digits and a scale, trailing zeros dropped: `52.5`.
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

/// Balance, price and the portfolio value of the recorded wallet.
fn reads_the_balance(vault: &VaultHandle, node: &dyn PortfolioNode, source: &Source, wallet: &str) {
    let report = refresh_portfolio_with(vault, node, std::slice::from_ref(source), None, T1)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, Vec::<String>::new());
    let db = database(vault);
    let row = (
        "cosmos".to_owned(),
        "ATOM".to_owned(),
        "12500000".to_owned(),
        6,
        T1.to_owned(),
    );
    assert_eq!(balances(&db, wallet), [row]);
    // 12.5 ATOM × 4.2 $.
    let totals = Portfolio::new(db).totals().expect("reads");
    let (network, value) = &totals.by_network[0];
    assert_eq!(network, "cosmos");
    assert_eq!(decimal(&value.raw, value.decimals), "52.5");
}

/// The stored history: two pages of the spent feed and one of the received feed, one row per transaction that moved
/// uatom or cost the wallet a fee; the transaction in both feeds is one row, the IBC-only one is none.
fn reads_the_history(vault: &VaultHandle, node: &dyn PortfolioNode, source: &Source, wallet: &str) {
    let report = refresh_history_with(vault, node, std::slice::from_ref(source), None, T1)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, Vec::<String>::new());
    let rows = Transactions::new(database(vault))
        .for_wallet(wallet, 100, 0)
        .expect("reads");
    let mut seen: Vec<(String, TxDirection, String, Option<String>, TxStatus)> = rows
        .iter()
        .map(|r| {
            let fee = r.fee.as_ref().map(|f| format!("{}/{}", f.raw, f.decimals));
            (
                r.hash[..2].to_owned(),
                r.direction,
                r.amount_raw.clone(),
                fee,
                r.status,
            )
        })
        .collect();
    seen.sort_by(|a, b| a.0.cmp(&b.0));
    let fee = |raw: &str| Some(format!("{raw}/6"));
    let ok = TxStatus::Confirmed;
    assert_eq!(
        seen,
        [
            (
                "a1".to_owned(),
                TxDirection::Out,
                "500000".to_owned(),
                fee("5000"),
                ok
            ),
            (
                "b2".to_owned(),
                TxDirection::In,
                "4513770".to_owned(),
                fee("4464"),
                ok
            ),
            (
                "c3".to_owned(),
                TxDirection::Out,
                "0".to_owned(),
                fee("3000"),
                TxStatus::Failed
            ),
            (
                "d4".to_owned(),
                TxDirection::Out,
                "0".to_owned(),
                fee("6000"),
                ok
            ),
            (
                "e5".to_owned(),
                TxDirection::In,
                "2000000".to_owned(),
                None,
                ok
            ),
        ]
    );
    assert!(
        rows.iter()
            .all(|r| r.chain_key == "cosmos" && r.asset == "ATOM" && r.decimals == 6)
    );
}

#[test]
fn a_cosmos_line_wallet_is_read_from_recorded_answers_and_keeps_its_data_offline() {
    let scratch = Scratch::new();
    let vault = opened_vault(&scratch);
    let wallet = import_key(&vault);
    let server = CosmosServer::start();
    let (sidecar, tap) = tapped_sidecar();
    let node = redirected(&sidecar, &server.root);
    let source = cosmos_at(&server.root);

    let status = NetMonitor::default()
        .run_round(std::slice::from_ref(&source), &node_of(&sidecar), T1)
        .expect("changes");
    assert!(
        status.networks[0].up,
        "the node reports the chain id of the Hub"
    );
    reads_the_balance(&vault, &node, &source, &wallet);
    reads_the_history(&vault, &node, &source, &wallet);

    server.silence();
    let report = refresh_portfolio_with(&vault, &node, std::slice::from_ref(&source), None, T2)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, ["Cosmos Hub"]);
    let kept = balances(&database(&vault), &wallet);
    assert!(kept.iter().all(|row| row.4 == T1), "the last balance stays");

    let traffic = tap.lock().expect("lock").clone();
    let key = vector("key");
    for secret in [key.clone(), key.to_uppercase(), format!("cosmos:{key}")] {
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
    let memo = "fictional memo";
    assert!(
        !contains(&traffic, memo.as_bytes()),
        "no memo reaches the core"
    );
}

/// By hand: `cargo test -p obsyd-core --test cosmos_data_flow -- --ignored` asks cosmos-rest.publicnode.com and
/// DefiLlama about the first account of the public test mnemonic.
#[test]
#[ignore = "asks the public network"]
fn the_public_node_answers_the_default_cosmos_source() {
    let scratch = Scratch::new();
    let vault = opened_vault(&scratch);
    import_key(&vault);
    let (sidecar, _) = tapped_sidecar();
    let node = node_of(&sidecar);
    let sources: Vec<Source> = resolve_sources(None)
        .into_iter()
        .filter(|s| s.kind == SourceKind::Cosmos)
        .collect();
    let status = NetMonitor::default()
        .run_round(&sources, &node, T1)
        .expect("changes");
    assert!(status.networks[0].up, "the public node is the Cosmos Hub");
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
