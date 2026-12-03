//! N07 criteria 1, 3 and 3a (ADR 0058) on recorded answers: a `suiprivkey1…` key line becomes a Sui wallet with its
//! address, the real sidecar reads its SUI and USDC, its history and the prices from one local server that answers only
//! with the files in `packages/sidecar/test/fixtures` (`sui-data`, `prices`), and the core stores them in the common
//! tables under the network key `sui`. Then the network drops: nothing is erased and Sui is named. The key never
//! reaches the sidecar. No public network; the ignored test asks the public service by hand.

mod common;

use common::evm::{node_of, opened_vault, tapped_sidecar};
use common::evm_data::redirected;
use common::sui_data::{SuiServer, answers};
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
        serde_json::from_str(include_str!("../src/signer/sui/vectors.json")).expect("json");
    vectors["rfc8032"][0][name].as_str().expect(name).to_owned()
}

fn database(vault: &VaultHandle) -> Database {
    vault
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("open")
}

fn sui_at(api_url: &str) -> Source {
    Source {
        name: "Sui".to_owned(),
        chain_id: 0,
        rpc_url: api_url.to_owned(),
        symbol: "SUI".to_owned(),
        history_url: Some(api_url.to_owned()),
        last_data: None,
        kind: SourceKind::Sui,
    }
}

/// Imports the first RFC 8032 test key from its `suiprivkey1…` line; returns the wallet id.
fn import_key(vault: &VaultHandle) -> String {
    let line = vector("suiprivkey");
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
    let mut rows: Vec<_> = rows
        .into_iter()
        .map(|b| (b.chain_key, b.asset, b.amount_raw, b.decimals, b.fetched_at))
        .collect();
    rows.sort();
    rows
}

/// An exact decimal from digits and a scale, trailing zeros dropped: `21.9`.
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
fn reads_the_balance(vault: &VaultHandle, node: &dyn PortfolioNode, source: &Source, wallet: &str) {
    let report = refresh_portfolio_with(vault, node, std::slice::from_ref(source), None, T1)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, Vec::<String>::new());
    let db = database(vault);
    let row = |asset: &str, raw: &str, decimals: u32| {
        let at = T1.to_owned();
        (
            "sui".to_owned(),
            asset.to_owned(),
            raw.to_owned(),
            decimals,
            at,
        )
    };
    assert_eq!(
        balances(&db, wallet),
        [
            row(answers()["found"].as_str().expect("found"), "777000000", 6),
            row("SUI", "4250000000", 9),
            row("USDC", "18500000", 6)
        ],
        "a coin outside the list is found (N09)"
    );
    // The found coin is shown under the symbol of its metadata (N09).
    assert_eq!(
        common::tokens::shown(&db, wallet),
        [
            (
                answers()["found"].as_str().expect("found").to_owned(),
                Some("FICT".to_owned()),
                true
            ),
            ("SUI".to_owned(), None, true),
            ("USDC".to_owned(), None, true)
        ]
    );
    // 4.25 SUI × 0.8 $, 18.5 USDC × 1 $ and 777 FICT × 2 $.
    let totals = Portfolio::new(db).totals().expect("reads");
    let (network, value) = &totals.by_network[0];
    assert_eq!(network, "sui");
    assert_eq!(decimal(&value.raw, value.decimals), "1575.9");
}

type Row = (String, TxDirection, String, Option<String>, TxStatus);

/// The stored history: two pages of the feed, a row per asset that moved and an empty send for gas only; the spam
/// coin is no row and a storage rebate larger than the gas is SUI in.
fn reads_the_history(vault: &VaultHandle, node: &dyn PortfolioNode, source: &Source, wallet: &str) {
    let report = refresh_history_with(vault, node, std::slice::from_ref(source), None, T1)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, Vec::<String>::new());
    let rows = Transactions::new(database(vault))
        .for_wallet(wallet, 100, 0)
        .expect("reads");
    let mut seen: Vec<Row> = rows
        .iter()
        .map(|r| {
            let fee = r.fee.as_ref().map(|f| format!("{}/{}", f.raw, f.decimals));
            (
                r.asset.clone(),
                r.direction,
                r.amount_raw.clone(),
                fee,
                r.status,
            )
        })
        .collect();
    seen.sort_by(|a, b| (&a.0, &a.2).cmp(&(&b.0, &b.2)));
    let ok = TxStatus::Confirmed;
    let gas = |raw: &str| Some(format!("{raw}/9"));
    let row = |asset: &str, direction, raw: &str, fee, status| -> Row {
        (asset.to_owned(), direction, raw.to_owned(), fee, status)
    };
    let (sent, got) = (TxDirection::Out, TxDirection::In);
    assert_eq!(
        seen,
        [
            row("SUI", sent, "0", gas("1009880"), TxStatus::Failed),
            row("SUI", sent, "1000000000", gas("1747880"), ok),
            row("SUI", got, "1500000", None, ok),
            row("SUI", sent, "2000000000", None, ok),
            row("SUI", got, "2500000000", None, ok),
            row("USDC", got, "15500000", None, ok),
            row("USDC", got, "3000000", None, ok),
        ]
    );
    assert!(rows.iter().all(|r| r.chain_key == "sui"));
}

#[test]
fn a_sui_key_wallet_is_read_from_recorded_answers_and_keeps_its_data_offline() {
    let scratch = Scratch::new();
    let vault = opened_vault(&scratch);
    let wallet = import_key(&vault);
    let server = SuiServer::start();
    let (sidecar, tap) = tapped_sidecar();
    let node = redirected(&sidecar, &server.root);
    let source = sui_at(&server.root);

    let status = NetMonitor::default()
        .run_round(std::slice::from_ref(&source), &node_of(&sidecar), T1)
        .expect("changes");
    assert!(status.networks[0].up, "the service reports Sui mainnet");
    reads_the_balance(&vault, &node, &source, &wallet);
    reads_the_history(&vault, &node, &source, &wallet);

    server.silence();
    let report = refresh_portfolio_with(&vault, &node, std::slice::from_ref(&source), None, T2)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, ["Sui"]);
    let kept = balances(&database(&vault), &wallet);
    assert!(kept.iter().all(|row| row.4 == T1), "the last balance stays");

    let traffic = tap.lock().expect("lock").clone();
    for secret in [vector("suiprivkey"), vector("base64"), vector("secret")] {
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
    let spam = "::spam::SPAM";
    assert!(
        !contains(&traffic, spam.as_bytes()),
        "an unlisted coin does not reach the core"
    );
}

/// By hand: `cargo test -p obsyd-core --test sui_data_flow -- --ignored` asks graphql.mainnet.sui.io and DefiLlama
/// about the address of the first RFC 8032 test key.
#[test]
#[ignore = "asks the public network"]
fn the_public_service_answers_the_default_sui_source() {
    let scratch = Scratch::new();
    let vault = opened_vault(&scratch);
    import_key(&vault);
    let (sidecar, _) = tapped_sidecar();
    let node = node_of(&sidecar);
    let sources: Vec<Source> = resolve_sources(None)
        .into_iter()
        .filter(|s| s.kind == SourceKind::Sui)
        .collect();
    let status = NetMonitor::default()
        .run_round(&sources, &node, T1)
        .expect("changes");
    assert!(status.networks[0].up, "the public service is Sui mainnet");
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
