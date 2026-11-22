//! N02 criteria 1–3 (ADR 0038) on recorded answers: the real sidecar reads balances and history from one local
//! server that answers only with the files in `packages/sidecar/test/fixtures/evm-data`; the core stores them with
//! the fetch time. Then the network drops: nothing is erased, the sources are named, and a fresh connection
//! monitor (the application after a restart) still knows the time of the last data. No public network; the two
//! tests that ask it are ignored and run by hand.

mod common;

use common::Scratch;
use common::evm::{node_of, opened_vault, tapped_sidecar};
use common::evm_data::{RecordedServer, WALLET, import_vector_wallets};
use obsyd_core::commands::{
    Connection, NetMonitor, RefreshReport, Source, SourceKind, VaultHandle, refresh_balances_with,
    refresh_history_with, resolve_sources,
};
use obsyd_core::db::{
    Balances, ChainSources, Database, Transactions, TxDirection, TxStatus, Wallets,
};

const T1: &str = "2026-11-19T10:00:00Z";
const T2: &str = "2026-11-19T11:00:00Z";
const USDC: &str = "USDC";
const UNLISTED: &str = "0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB";

fn database(vault: &VaultHandle) -> Database {
    vault
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("open")
}

fn ethereum_at(url: &str) -> Source {
    Source {
        name: "Ethereum".to_owned(),
        chain_id: 1,
        rpc_url: url.to_owned(),
        symbol: "ETH".to_owned(),
        history_url: Some(url.to_owned()),
        last_data: None,
        kind: SourceKind::Evm,
    }
}

fn balances_of(database: &Database, address: &str) -> Vec<(String, String, String)> {
    let wallet = Wallets::new(database.clone())
        .find("evm", address)
        .expect("reads")
        .expect("stored");
    let rows = Balances::new(database.clone())
        .for_wallet(&wallet.id)
        .expect("reads");
    rows.into_iter()
        .map(|b| (b.asset, b.amount_raw, b.fetched_at))
        .collect()
}

#[test]
fn recorded_answers_are_stored_with_their_time_and_survive_a_dropped_network() {
    let scratch = Scratch::new();
    let vault = opened_vault(&scratch);
    let keys = import_vector_wallets(&vault);
    let server = RecordedServer::start();
    let (sidecar, tap) = tapped_sidecar();
    let node = node_of(&sidecar);
    let sources = [ethereum_at(&server.url)];

    let report = refresh_balances_with(&vault, &node, &sources, None, T1)
        .0
        .expect("refreshes");
    assert_eq!(
        report,
        RefreshReport {
            written: 4,
            failed: Vec::new()
        }
    );
    let db = database(&vault);
    let first = balances_of(&db, WALLET);
    assert_eq!(
        first[0],
        (
            "ETH".to_owned(),
            "1500000000000000000".to_owned(),
            T1.to_owned()
        )
    );
    assert_eq!(
        first[1],
        (USDC.to_owned(), "2500000".to_owned(), T1.to_owned())
    );
    let second = balances_of(&db, "0x13978aee95f38490e9769C39B2773Ed763d9cd5F");
    let assets: Vec<&str> = second.iter().map(|(asset, ..)| asset.as_str()).collect();
    assert_eq!(
        assets,
        ["ETH", "LINK"],
        "a zero token is not added, a failed one is not written"
    );

    let report = refresh_history_with(&vault, &node, &sources, None, T1)
        .0
        .expect("refreshes");
    assert_eq!(
        report,
        RefreshReport {
            written: 8,
            failed: Vec::new()
        }
    );
    let wallet = Wallets::new(db.clone())
        .find("evm", WALLET)
        .expect("reads")
        .expect("stored");
    let history = Transactions::new(db.clone())
        .for_wallet(&wallet.id, 50, 0)
        .expect("reads");
    assert_eq!(history.len(), 8);
    let usdc_in = history
        .iter()
        .find(|t| t.asset == USDC && t.direction == TxDirection::In)
        .expect("USDC in");
    assert_eq!(
        usdc_in.amount_raw, "3000000",
        "two transfers of one hash add up"
    );
    assert!(
        history.iter().any(|t| t.asset == UNLISTED),
        "an unlisted token is its contract"
    );
    assert!(history.iter().any(|t| t.status == TxStatus::Failed));
    assert!(
        history
            .iter()
            .any(|t| t.status == TxStatus::Pending && t.ts == T1)
    );
    assert!(
        history
            .iter()
            .any(|t| t.direction == TxDirection::SelfTransfer)
    );

    server.silence();
    let report = refresh_balances_with(&vault, &node, &sources, None, T2)
        .0
        .expect("refreshes");
    assert_eq!(
        report,
        RefreshReport {
            written: 0,
            failed: vec!["Ethereum".to_owned()]
        }
    );
    let report = refresh_history_with(&vault, &node, &sources, None, T2)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, ["Ethereum"]);
    assert_eq!(
        balances_of(&db, WALLET),
        first,
        "the last data stays as it was"
    );
    assert_eq!(
        Transactions::new(db.clone())
            .for_wallet(&wallet.id, 50, 0)
            .expect("reads"),
        history
    );

    // The application after a restart without network: the own RPC of every default network, the own Esplora of
    // Bitcoin (N03), the own Solana node (N04), the own TON API (N05), the own Cosmos node (N06) and the own Sui service
    // (N07) are the silent server.
    for default in obsyd_core::commands::DEFAULT_SOURCES {
        ChainSources::new(db.clone())
            .insert(&format!("evm:{}", default.chain_id), &server.url)
            .expect("adds");
    }
    for key in ["bitcoin", "solana", "cosmos", "ton", "sui"] {
        ChainSources::new(db.clone())
            .insert(key, &server.url)
            .expect("adds");
    }
    let restarted = resolve_sources(Some(&db));
    let status = NetMonitor::default()
        .run_round(&restarted, &node, T2)
        .expect("tells");
    assert_eq!(status.connection, Connection::Off);
    assert_eq!(
        status.last_ok.as_deref(),
        Some(T1),
        "the banner gets the time of the stored data"
    );
    let traffic = String::from_utf8_lossy(&tap.lock().expect("tap").clone()).to_ascii_lowercase();
    assert!(traffic.contains("evm.balances") && traffic.contains("evm.history"));
    for key in &keys {
        assert!(
            !traffic.contains(key.as_str()),
            "a private key reached the sidecar"
        );
    }
}

/// By hand, once: `cargo test -p obsyd-core --test evm_data_flow -- --ignored`. The public node of every default
/// network and the keyless explorers (Ethereum, Optimism) are asked about the Multicall3 contract (a well-known
/// public contract, nobody's wallet) through the sidecar, with the token list of each network.
#[test]
#[ignore = "asks the public nodes of the default networks and Blockscout"]
fn the_public_node_and_explorer_answer_in_the_recorded_format() {
    use obsyd_core::commands::{
        DEFAULT_SOURCES, EvmDataNode, EvmNode, HistoryItems, HistoryKind, tokens_of,
    };
    let (sidecar, _) = tapped_sidecar();
    let node = node_of(&sidecar);
    let contract = "0xcA11bde05977b3631167028862bE2a173976CA11".to_owned();
    for source in DEFAULT_SOURCES {
        assert_eq!(
            node.chain_id(source.rpc_url),
            Ok(source.chain_id),
            "{}",
            source.name
        );
        let tokens = tokens_of(&format!("evm:{}", source.chain_id));
        let addresses: Vec<String> = tokens.iter().map(|t| t.address.clone()).collect();
        let reply = node
            .balances(source.rpc_url, std::slice::from_ref(&contract), &addresses)
            .unwrap_or_else(|_| panic!("the node of {} answers", source.name));
        assert!(reply.native[0].is_some(), "{}", source.name);
        assert_eq!(reply.tokens[0].len(), tokens.len());
        assert!(
            reply.tokens[0].iter().all(Option::is_some),
            "{}",
            source.name
        );
        let Some(api) = source.history_url else {
            continue;
        };
        let page = node
            .history(api, &contract, HistoryKind::Transactions, None)
            .unwrap_or_else(|_| panic!("the explorer of {} answers", source.name));
        let HistoryItems::Transactions(items) = page.items else {
            panic!("transactions")
        };
        assert!(!items.is_empty() && page.next.is_some(), "{}", source.name);
        let page = node
            .history(api, &contract, HistoryKind::TokenTransfers, None)
            .unwrap_or_else(|_| panic!("the explorer of {} answers", source.name));
        assert!(matches!(page.items, HistoryItems::TokenTransfers(_)));
    }
}
