//! N08 criteria 1–2 (ADR 0040) on recorded answers: the five default EVM networks, each served by its own local
//! node that reports its chain id, are read by the real sidecar — native coin and listed tokens under
//! `evm:<chain id>`, prices of every network (one coin per asset, a doubtful price not taken), a value and a
//! snapshot per network. A node of another chain and a silent node are named in the report and the other networks
//! are written; networks without a keyless explorer have no history and that is no failure. No public network.

mod common;

use common::Scratch;
use common::evm::{opened_vault, tapped_sidecar};
use common::evm_data::{RecordedServer, WALLET, import_vector_wallets, redirected};
use obsyd_core::commands::{
    DEFAULT_SOURCES, Source, SourceKind, VaultHandle, refresh_history_with, refresh_portfolio_with,
};
use obsyd_core::db::decimal::format_decimal;
use obsyd_core::db::{Balances, Database, Portfolio, Prices, Transactions, Usd, Wallets};

const T1: &str = "2026-11-19T10:00:00Z";
const SECOND: &str = "0x13978aee95f38490e9769C39B2773Ed763d9cd5F";

fn database(vault: &VaultHandle) -> Database {
    vault
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("open")
}

/// One recorded node per default network; `lying` reports Ethereum's chain id instead of its own.
fn servers(lying: Option<u64>) -> Vec<RecordedServer> {
    DEFAULT_SOURCES
        .iter()
        .map(|d| {
            let reported = if lying == Some(d.chain_id) {
                1
            } else {
                d.chain_id
            };
            RecordedServer::network(d.chain_id, reported)
        })
        .collect()
}

/// The defaults as they are, with every address moved to the network's local server.
fn defaults_at(servers: &[RecordedServer]) -> Vec<Source> {
    DEFAULT_SOURCES
        .iter()
        .zip(servers)
        .map(|(d, server)| Source {
            name: d.name.to_owned(),
            chain_id: d.chain_id,
            rpc_url: server.url.clone(),
            symbol: d.symbol.to_owned(),
            history_url: d.history_url.map(|_| server.url.clone()),
            last_data: None,
            kind: SourceKind::Evm,
        })
        .collect()
}

fn wallet_id(db: &Database, address: &str) -> String {
    Wallets::new(db.clone())
        .find("evm", address)
        .expect("reads")
        .expect("stored")
        .id
}

/// `(network, asset, amount)` of a wallet's balances on the networks other than Ethereum.
fn balances(db: &Database, address: &str) -> Vec<(String, String, String)> {
    let mut rows: Vec<_> = Balances::new(db.clone())
        .for_wallet(&wallet_id(db, address))
        .expect("reads")
        .into_iter()
        .filter(|b| b.chain_key != "evm:1")
        .map(|b| (b.chain_key, b.asset, b.amount_raw))
        .collect();
    rows.sort();
    rows
}

fn rows(list: &[(&str, &str, &str)]) -> Vec<(String, String, String)> {
    let mut rows: Vec<_> = list
        .iter()
        .map(|(n, a, v)| ((*n).to_owned(), (*a).to_owned(), (*v).to_owned()))
        .collect();
    rows.sort();
    rows
}

fn plain(usd: &Usd) -> String {
    format_decimal(&usd.raw, usd.decimals).expect("digits")
}

#[test]
fn five_default_networks_are_read_valued_and_snapshotted_on_recorded_answers() {
    let scratch = Scratch::new();
    let vault = opened_vault(&scratch);
    import_vector_wallets(&vault);
    let servers = servers(None);
    let (sidecar, _) = tapped_sidecar();
    let node = redirected(&sidecar, &servers[0].url);
    let report = refresh_portfolio_with(&vault, &node, &defaults_at(&servers), None, T1)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, Vec::<String>::new());
    let db = database(&vault);
    assert_eq!(
        balances(&db, WALLET),
        rows(&[
            ("evm:56", "BNB", "2000000000000000000"),
            ("evm:56", "USDT", "10000000000000000000"),
            ("evm:42161", "ETH", "500000000000000000"),
            ("evm:42161", "ARB", "100000000000000000000"),
            ("evm:10", "ETH", "0"),
            ("evm:10", "OP", "50000000000000000000"),
            ("evm:8453", "ETH", "100000000000000000"),
            ("evm:8453", "USDC", "3000000"),
        ])
    );
    assert_eq!(
        balances(&db, SECOND),
        rows(&[
            ("evm:56", "BNB", "0"),
            ("evm:42161", "ETH", "0"),
            ("evm:42161", "USDC", "4000000"),
            ("evm:10", "ETH", "250000000000000000"),
            ("evm:8453", "ETH", "0"),
        ])
    );
    let priced: Vec<String> = Prices::new(db.clone())
        .all()
        .expect("reads")
        .into_iter()
        .map(|p| p.asset)
        .collect();
    assert_eq!(priced, ["ARB", "BNB", "DAI", "ETH", "LINK", "USDC", "USDT"]);

    let portfolio = Portfolio::new(db.clone());
    let totals = portfolio.totals().expect("reads");
    let mut by_network: Vec<(String, String)> = totals
        .by_network
        .iter()
        .map(|(network, usd)| (network.clone(), plain(usd)))
        .collect();
    by_network.sort();
    assert_eq!(
        by_network,
        [
            // As in D01: 1.5 ETH, 2.5 USDC and 7 LINK.
            ("evm:1".to_owned(), "2711.81619315250000025".to_owned()),
            // 0.25 ETH; 50 OP has a price of confidence 0.4, which is not taken.
            ("evm:10".to_owned(), "451.552745".to_owned()),
            // 0.5 ETH, 100 ARB × 0.125 and 4 USDC priced as Ethereum USDC.
            ("evm:42161".to_owned(), "919.6050456440000004".to_owned()),
            // 2 BNB × 590.5 and 10 USDT (18 decimals on BSC) × 1.
            ("evm:56".to_owned(), "1191".to_owned()),
            ("evm:8453".to_owned(), "183.6207647330000003".to_owned()),
        ]
    );
    let total = totals.total.expect("valued");
    assert_eq!(plain(&total), "5457.59474852950000095");
    for source in DEFAULT_SOURCES {
        let key = format!("evm:{}", source.chain_id);
        assert_eq!(portfolio.snapshots(Some(&key), 10).expect("reads").len(), 1);
    }
    assert_eq!(portfolio.snapshots(None, 10).expect("reads")[0].usd, total);
}

#[test]
fn another_chain_and_a_silent_node_are_named_and_the_other_networks_are_written() {
    let scratch = Scratch::new();
    let vault = opened_vault(&scratch);
    import_vector_wallets(&vault);
    let servers = servers(Some(8453));
    servers[1].silence();
    let sources = defaults_at(&servers);
    let (sidecar, _) = tapped_sidecar();
    let node = redirected(&sidecar, &servers[0].url);
    let report = refresh_portfolio_with(&vault, &node, &sources, None, T1)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, ["BSC", "Base"]);
    let db = database(&vault);
    let networks: Vec<String> = balances(&db, WALLET).into_iter().map(|b| b.0).collect();
    assert!(networks.contains(&"evm:42161".to_owned()) && networks.contains(&"evm:10".to_owned()));
    assert!(
        !networks.iter().any(|n| n == "evm:56" || n == "evm:8453"),
        "a silent node and a node of another chain write nothing: {networks:?}"
    );

    let report = refresh_history_with(&vault, &node, &sources, None, T1)
        .0
        .expect("refreshes");
    assert_eq!(
        report.failed,
        Vec::<String>::new(),
        "a network without an explorer is not asked and not a failure"
    );
    let mut with_history: Vec<String> = Transactions::new(db.clone())
        .for_wallet(&wallet_id(&db, WALLET), 200, 0)
        .expect("reads")
        .into_iter()
        .map(|tx| tx.chain_key)
        .collect();
    with_history.dedup();
    with_history.sort();
    with_history.dedup();
    assert_eq!(with_history, ["evm:1", "evm:10"]);
}
