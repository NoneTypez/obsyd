//! N04 criteria 1, 3 and 3a (ADR 0055) on recorded answers: a Solana keypair line becomes a Solana wallet, the real
//! sidecar reads its SOL, its USDC, its history and the prices from one local server that answers only with the
//! files in `packages/sidecar/test/fixtures` (`sol-data`, `prices`), and the core stores them in the common tables
//! under the network key `solana`. Then the network drops: nothing is erased and Solana is named. The key never
//! reaches the sidecar. No public network; the ignored test asks the public node by hand.

mod common;

use common::evm::{node_of, opened_vault, tapped_sidecar};
use common::evm_data::redirected;
use common::sol_data::{SolanaServer, answers};
use common::{Scratch, contains};
use obsyd_core::commands::{
    NetMonitor, PortfolioNode, Source, SourceKind, VaultHandle, import_evm_lines_with,
    refresh_history_with, refresh_portfolio_with, resolve_sources,
};
use obsyd_core::db::{
    Balances, Database, Portfolio, Transactions, TxDirection, TxStatus, Usd, Wallets,
};
use serde_json::Value;

const T1: &str = "2026-11-21T12:00:00Z";
const T2: &str = "2026-11-21T13:00:00Z";

fn vector(name: &str) -> String {
    let vectors: Value =
        serde_json::from_str(include_str!("../src/signer/solana/vectors.json")).expect("json");
    vectors["rfc8032"][0][name].as_str().expect(name).to_owned()
}

fn database(vault: &VaultHandle) -> Database {
    vault
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("open")
}

fn solana_at(rpc_url: &str) -> Source {
    Source {
        name: "Solana".to_owned(),
        chain_id: 0,
        rpc_url: rpc_url.to_owned(),
        symbol: "SOL".to_owned(),
        history_url: Some(rpc_url.to_owned()),
        last_data: None,
        kind: SourceKind::Solana,
    }
}

/// Imports the RFC 8032 test key 1 from its base58 keypair line; returns the wallet id.
fn import_key_one(vault: &VaultHandle) -> String {
    let line = vector("keypair");
    let report = vault
        .call(|v| Ok(import_evm_lines_with(v, &[line.as_str()])))
        .0;
    let mut report = report.expect("runs").expect("imports");
    let wallet = report.accepted.remove(0);
    assert_eq!(
        wallet.address,
        answers()["wallet"].as_str().expect("wallet")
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

/// Balances, prices and the portfolio value of the recorded wallet.
fn reads_the_balances(vault: &VaultHandle, node: &dyn PortfolioNode, source: &Source) {
    let report = refresh_portfolio_with(vault, node, std::slice::from_ref(source), None, T1)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, Vec::<String>::new());
    let db = database(vault);
    let wallet = import_id(&db);
    let row = |asset: &str, amount: &str, decimals: u32| {
        (
            "solana".to_owned(),
            asset.to_owned(),
            amount.to_owned(),
            decimals,
            T1.to_owned(),
        )
    };
    assert_eq!(
        balances(&db, &wallet),
        [
            row(answers()["found"].as_str().expect("found"), "1000", 0),
            row(
                answers()["found2022"].as_str().expect("found2022"),
                "4200000000",
                9
            ),
            row("SOL", "1234567890", 9),
            row("USDC", "65000000", 6)
        ],
        "USDT never held is not written; every other mint is found (N09), Token-2022 too"
    );
    // The priced found mint is shown under the symbol DefiLlama gives it; the Token-2022 mint nobody prices and the
    // wallet never bought is spam, hidden (N09).
    let found = answers()["found"].as_str().expect("found").to_owned();
    assert_eq!(
        common::tokens::shown(&db, &wallet),
        [
            (found, Some("FICTC".to_owned()), true),
            ("SOL".to_owned(), None, true),
            ("USDC".to_owned(), None, true)
        ]
    );
    // 1.23456789 SOL × 180.5 $ + 65 USDC × 0.9998 $ + 1000 FICTC × 0.25 $.
    let totals = Portfolio::new(db).totals().expect("reads");
    let value = Usd {
        raw: "537826504145".to_owned(),
        decimals: 9,
    };
    assert_eq!(totals.by_network, [("solana".to_owned(), value)]);
}

fn import_id(db: &Database) -> String {
    let wallets = Wallets::new(db.clone()).list().expect("lists");
    wallets[0].id.clone()
}

/// The stored history of the recorded wallet: both feeds, each transaction once per asset.
fn reads_the_history(vault: &VaultHandle, node: &dyn PortfolioNode, source: &Source) {
    let report = refresh_history_with(vault, node, std::slice::from_ref(source), None, T1)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, Vec::<String>::new());
    let db = database(vault);
    let rows = Transactions::new(db.clone())
        .for_wallet(&import_id(&db), 100, 0)
        .expect("reads");
    assert_eq!(
        rows.len(),
        26,
        "27 signatures on three pages, one the node does not have"
    );
    let usdc_in = rows
        .iter()
        .find(|r| r.asset == "USDC" && r.direction == TxDirection::In)
        .expect("the transfer to the token account");
    assert_eq!(
        (usdc_in.amount_raw.as_str(), usdc_in.decimals),
        ("25000000", 6)
    );
    let sent = rows
        .iter()
        .find(|r| {
            r.asset == "SOL" && r.direction == TxDirection::Out && r.amount_raw == "200000000"
        })
        .expect("the SOL sent");
    let fee = sent.fee.clone().expect("the wallet paid");
    assert_eq!((fee.raw.as_str(), fee.decimals), ("5000", 9));
    assert!(
        rows.iter()
            .any(|r| r.status == TxStatus::Failed && r.amount_raw == "0")
    );
    assert!(rows.iter().all(|r| r.chain_key == "solana"));
}

#[test]
fn a_keypair_wallet_is_read_from_recorded_answers_and_keeps_its_data_offline() {
    let scratch = Scratch::new();
    let vault = opened_vault(&scratch);
    let wallet = import_key_one(&vault);
    let server = SolanaServer::start();
    let (sidecar, tap) = tapped_sidecar();
    let node = redirected(&sidecar, &server.root);
    let source = solana_at(&server.root);

    let monitor = NetMonitor::default();
    let status = monitor
        .run_round(std::slice::from_ref(&source), &node_of(&sidecar), T1)
        .expect("changes");
    assert!(
        status.networks[0].up,
        "the node reports the mainnet genesis"
    );
    reads_the_balances(&vault, &node, &source);
    reads_the_history(&vault, &node, &source);

    server.silence();
    let report = refresh_portfolio_with(&vault, &node, std::slice::from_ref(&source), None, T2)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, ["Solana"]);
    let kept = balances(&database(&vault), &wallet);
    assert!(kept.iter().all(|row| row.4 == T1), "the last balances stay");

    let traffic = tap.lock().expect("lock").clone();
    for secret in [vector("keypair"), vector("secret")] {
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

/// By hand: `cargo test -p obsyd-core --test sol_data_flow -- --ignored` asks the public Solana node and DefiLlama
/// about the address of the RFC 8032 test key 1.
#[test]
#[ignore = "asks the public network"]
fn the_public_node_answers_the_default_solana_source() {
    let scratch = Scratch::new();
    let vault = opened_vault(&scratch);
    import_key_one(&vault);
    let (sidecar, _) = tapped_sidecar();
    let node = node_of(&sidecar);
    let sources: Vec<Source> = resolve_sources(None)
        .into_iter()
        .filter(|s| s.kind == SourceKind::Solana)
        .collect();
    let status = NetMonitor::default()
        .run_round(&sources, &node, T1)
        .expect("changes");
    assert!(status.networks[0].up, "the public node is mainnet");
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
