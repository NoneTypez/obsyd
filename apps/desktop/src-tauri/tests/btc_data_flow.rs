//! N03 criteria 1, 3 and 3a (ADR 0054) on recorded answers: a WIF line becomes a Bitcoin wallet, the real sidecar
//! reads its balance, history and the BTC price from one local server that answers only with the files in
//! `packages/sidecar/test/fixtures` (`btc-data`, `prices`), and the core stores them in the tables of the EVM data
//! under the network key `bitcoin`. Then the network drops: nothing is erased and Bitcoin is named. The key never
//! reaches the sidecar. No public network; the ignored test asks mempool.space by hand.

mod common;

use common::btc_data::{EsploraServer, KEY_ONE_WIF, WALLET};
use common::evm::{node_of, opened_vault, tapped_sidecar};
use common::evm_data::redirected;
use common::{Scratch, contains};
use obsyd_core::commands::{
    NetMonitor, Source, SourceKind, VaultHandle, import_evm_lines_with, refresh_history_with,
    refresh_portfolio_with, resolve_sources,
};
use obsyd_core::db::{Balances, Database, Portfolio, Transactions, TxDirection, TxStatus, Usd};

const T1: &str = "2026-11-21T12:00:00Z";
const T2: &str = "2026-11-21T13:00:00Z";

fn database(vault: &VaultHandle) -> Database {
    vault
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("open")
}

fn bitcoin_at(api: &str) -> Source {
    Source {
        name: "Bitcoin".to_owned(),
        chain_id: 0,
        rpc_url: api.to_owned(),
        symbol: "BTC".to_owned(),
        history_url: Some(api.to_owned()),
        last_data: None,
        kind: SourceKind::Bitcoin,
    }
}

/// Imports key 1 from its WIF line; returns the wallet id.
fn import_key_one(vault: &VaultHandle) -> String {
    let report = vault
        .call(|v| Ok(import_evm_lines_with(v, &[KEY_ONE_WIF])))
        .0;
    let mut report = report.expect("runs").expect("imports");
    let wallet = report.accepted.remove(0);
    assert_eq!(wallet.address, WALLET);
    wallet.id
}

/// (hash, direction, amount, fee, status) of every stored transaction of the wallet, newest first.
/// A history row as the test compares it: hash, direction, amount, fee with its decimals, status.
type Row = (String, TxDirection, String, Option<(String, u32)>, TxStatus);

fn history(db: &Database, wallet: &str) -> Vec<Row> {
    let rows = Transactions::new(db.clone())
        .for_wallet(wallet, 100, 0)
        .expect("reads");
    rows.into_iter()
        .inspect(|t| {
            assert_eq!(
                (t.chain_key.as_str(), t.asset.as_str(), t.decimals),
                ("bitcoin", "BTC", 8)
            )
        })
        .map(|t| {
            let fee = t.fee.map(|fee| (fee.raw, fee.decimals));
            (t.hash, t.direction, t.amount_raw, fee, t.status)
        })
        .collect()
}

#[test]
fn a_wif_wallet_is_read_from_recorded_esplora_answers_and_keeps_its_data_offline() {
    let scratch = Scratch::new();
    let vault = opened_vault(&scratch);
    let wallet = import_key_one(&vault);
    let server = EsploraServer::start();
    let (sidecar, tap) = tapped_sidecar();
    let node = redirected(&sidecar, &server.root);
    let sources = [bitcoin_at(&server.api)];

    let monitor = NetMonitor::default();
    let status = monitor
        .run_round(&sources, &node_of(&sidecar), T1)
        .expect("changes");
    assert!(status.networks[0].up, "the Esplora gives its newest block");

    let report = refresh_portfolio_with(&vault, &node, &sources, None, T1)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, Vec::<String>::new());
    let db = database(&vault);
    let balances = Balances::new(db.clone())
        .for_wallet(&wallet)
        .expect("reads");
    let stored: Vec<_> = balances
        .iter()
        .map(|b| {
            (
                b.chain_key.as_str(),
                b.asset.as_str(),
                b.amount_raw.as_str(),
                b.decimals,
                b.fetched_at.as_str(),
            )
        })
        .collect();
    // 150 000 funded − 100 000 spent + 20 000 in the mempool.
    assert_eq!(stored, [("bitcoin", "BTC", "70000", 8, T1)]);
    // 0.0007 BTC × 91 234.56 $.
    let totals = Portfolio::new(db.clone()).totals().expect("reads");
    let value = Usd {
        raw: "63864192".to_owned(),
        decimals: 6,
    };
    assert_eq!(totals.by_network, [("bitcoin".to_owned(), value)]);

    let report = refresh_history_with(&vault, &node, &sources, None, T1)
        .0
        .expect("refreshes");
    assert_eq!((report.written, report.failed.len()), (29, 0));
    let rows = history(&db, &wallet);
    let find = |n: u8| {
        rows.iter()
            .find(|r| r.0 == format!("{n:02x}").repeat(32))
            .expect("stored")
            .clone()
    };
    assert_eq!(find(1).1, TxDirection::In);
    assert_eq!(find(1).4, TxStatus::Pending);
    assert_eq!(find(2).2, "10002");
    assert_eq!(
        find(0x28),
        (
            "28".repeat(32),
            TxDirection::Out,
            "69000".to_owned(),
            Some(("1000".to_owned(), 8)),
            TxStatus::Confirmed
        )
    );
    assert_eq!(
        (find(0x29).1, find(0x29).2.as_str()),
        (TxDirection::SelfTransfer, "49000")
    );
    assert_eq!(
        (find(0x2a).1, find(0x2a).2.as_str()),
        (TxDirection::In, "312500000")
    );

    server.silence();
    let report = refresh_portfolio_with(&vault, &node, &sources, None, T2)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, ["Bitcoin"]);
    let kept = Balances::new(db.clone())
        .for_wallet(&wallet)
        .expect("reads");
    assert_eq!(kept[0].fetched_at, T1, "the last balance stays");
    assert!(
        !monitor
            .run_round(&sources, &node_of(&sidecar), T2)
            .expect("changes")
            .networks[0]
            .up
    );

    let traffic = tap.lock().expect("lock").clone();
    assert!(
        !contains(&traffic, KEY_ONE_WIF.as_bytes()),
        "the WIF never reaches the sidecar"
    );
    assert!(
        !contains(&traffic, format!("{:064x}", 1).as_bytes()),
        "nor the key bytes"
    );
    assert!(server.seen().iter().all(|path| !path.contains(KEY_ONE_WIF)));
}

/// By hand: `cargo test -p obsyd-core --test btc_data_flow -- --ignored` asks the public Esplora of mempool.space
/// about the BIP-173 example address.
#[test]
#[ignore = "asks the public network"]
fn the_public_esplora_answers_the_default_bitcoin_source() {
    let scratch = Scratch::new();
    let vault = opened_vault(&scratch);
    import_key_one(&vault);
    let (sidecar, _) = tapped_sidecar();
    let node = node_of(&sidecar);
    let sources: Vec<Source> = resolve_sources(None)
        .into_iter()
        .filter(|s| s.kind == SourceKind::Bitcoin)
        .collect();
    assert!(
        NetMonitor::default()
            .run_round(&sources, &node, T1)
            .expect("changes")
            .networks[0]
            .up
    );
    let report = refresh_history_with(&vault, &node, &sources, None, T1)
        .0
        .expect("refreshes");
    assert!(
        report.failed.is_empty() && report.written > 25,
        "{report:?}"
    );
}
