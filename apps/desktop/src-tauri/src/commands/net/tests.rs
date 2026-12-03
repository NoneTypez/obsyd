//! Data sources and the connection state (X02, ADR 0037): the public default, an own RPC instead of it, own
//! networks, one round of answers, the time of the last answer, and the monitor that tells only changes.

use std::collections::HashMap;
use std::sync::Mutex;
use std::time::Duration;

use super::{
    Connection, DEFAULT_SOURCES, NetMonitor, Source, SourceKind, SourceStatus, iso_utc,
    resolve_sources,
};
use crate::commands::btc_data::BitcoinNode;
use crate::commands::btc_data::node::{BtcPage, BtcSums};
use crate::commands::sol_data::node::SolPage;
use crate::commands::sol_data::{SolBalances, SolanaNode};
use crate::commands::{EvmNode, NodeError, RefreshReport};
use crate::db::test_support::add_secret;
use crate::db::test_support::memory_database;
use crate::db::{
    BalanceUpdate, Balances, ChainSources, Database, EvmChains, NewEvmChain, NewWallet,
    WalletOrigin, Wallets,
};

const T1: &str = "2026-11-19T10:05:00Z";
const T2: &str = "2026-11-19T10:06:00Z";

/// A node that answers each RPC address with what the test set.
#[derive(Default)]
pub(super) struct FakeNode(Mutex<HashMap<String, Result<u64, NodeError>>>);

impl FakeNode {
    pub(super) fn set(&self, url: &str, answer: Result<u64, NodeError>) {
        self.0.lock().expect("lock").insert(url.to_owned(), answer);
    }
}

impl EvmNode for FakeNode {
    fn chain_id(&self, rpc_url: &str) -> Result<u64, NodeError> {
        self.0
            .lock()
            .expect("lock")
            .get(rpc_url)
            .copied()
            .unwrap_or(Err(NodeError::Network))
    }

    fn balance(&self, _: &str, _: &str) -> Result<String, NodeError> {
        Err(NodeError::Network)
    }
}

/// These tests ask EVM sources only.
impl BitcoinNode for FakeNode {
    fn tip(&self, _: &str) -> Result<u64, NodeError> {
        Err(NodeError::Network)
    }

    fn btc_balances(&self, _: &str, _: &[String]) -> Result<Vec<BtcSums>, NodeError> {
        Err(NodeError::Network)
    }

    fn btc_history(&self, _: &str, _: &str, _: Option<&str>) -> Result<BtcPage, NodeError> {
        Err(NodeError::Network)
    }
}

impl SolanaNode for FakeNode {
    fn genesis(&self, _: &str) -> Result<String, NodeError> {
        Err(NodeError::Network)
    }

    fn sol_balances(&self, _: &str, _: &[String], _: &[String]) -> Result<SolBalances, NodeError> {
        Err(NodeError::Network)
    }

    fn sol_token_accounts(&self, _: &str, _: &str, _: &[String]) -> Result<Vec<String>, NodeError> {
        Err(NodeError::Network)
    }

    fn sol_history(
        &self,
        _: &str,
        _: &str,
        _: &str,
        _: Option<&str>,
    ) -> Result<SolPage, NodeError> {
        Err(NodeError::Network)
    }
}

fn source(name: &str, chain_id: u64, url: &str) -> Source {
    Source {
        name: name.to_owned(),
        chain_id,
        rpc_url: url.to_owned(),
        symbol: "FICT".to_owned(),
        history_url: None,
        last_data: None,
        kind: SourceKind::Evm,
    }
}

fn ethereum(url: &str) -> Source {
    Source {
        symbol: "ETH".to_owned(),
        history_url: Some("https://eth.blockscout.com".to_owned()),
        ..source("Ethereum", 1, url)
    }
}

fn two_sources() -> Vec<Source> {
    vec![
        source("Fictional One", 31_337, "http://127.0.0.1:1"),
        source("Fictional Two", 31_338, "http://127.0.0.1:2"),
    ]
}

fn up(name: &str, at: &str) -> SourceStatus {
    SourceStatus {
        name: name.to_owned(),
        up: true,
        last_ok: Some(at.to_owned()),
    }
}

#[test]
fn time_is_written_in_iso_utc() {
    assert_eq!(iso_utc(0), "1970-01-01T00:00:00Z");
    assert_eq!(iso_utc(1_795_082_700_000), T1);
    assert_eq!(iso_utc(1_709_251_199_999), "2024-02-29T23:59:59Z");
    assert_eq!(iso_utc(951_868_800_000), "2000-03-01T00:00:00Z");
}

#[test]
fn an_own_rpc_replaces_the_public_one_and_own_networks_follow() {
    let database = memory_database();
    ChainSources::new(database.clone())
        .insert("evm:1", "http://127.0.0.1:8545/own")
        .expect("adds");
    EvmChains::new(database.clone())
        .insert(NewEvmChain {
            label: "Fictional Local".to_owned(),
            chain_id: 31_337,
            rpc_url: "http://127.0.0.1:8546".to_owned(),
            symbol: "FICT".to_owned(),
        })
        .expect("adds");
    let sources = resolve_sources(Some(&database));
    assert_eq!(sources[0], ethereum("http://127.0.0.1:8545/own"));
    assert_eq!(
        sources.last(),
        Some(&source("Fictional Local", 31_337, "http://127.0.0.1:8546"))
    );
    // The five EVM defaults, Bitcoin (N03), Solana (N04), the Cosmos Hub (N06), TON (N05), Sui (N07), then the own
    // network.
    assert_eq!(sources.len(), DEFAULT_SOURCES.len() + 6);
}

#[test]
fn every_source_answering_is_connected() {
    let node = FakeNode::default();
    node.set("http://127.0.0.1:1", Ok(31_337));
    node.set("http://127.0.0.1:2", Ok(31_338));
    let monitor = NetMonitor::default();
    let status = monitor
        .run_round(&two_sources(), &node, T1)
        .expect("the first round changes the state");
    assert_eq!(status.connection, Connection::Ok);
    assert_eq!(
        status.networks,
        [up("Fictional One", T1), up("Fictional Two", T1)]
    );
    assert!(status.exchanges.is_empty());
    assert_eq!(status.last_ok.as_deref(), Some(T1));
}

#[test]
fn a_wrong_chain_id_or_no_answer_is_a_source_that_does_not_answer() {
    let node = FakeNode::default();
    node.set("http://127.0.0.1:1", Ok(31_337));
    node.set("http://127.0.0.1:2", Ok(1));
    let monitor = NetMonitor::default();
    let status = monitor
        .run_round(&two_sources(), &node, T1)
        .expect("changes");
    assert_eq!(status.connection, Connection::Partial);
    assert_eq!(
        status.networks[1],
        SourceStatus {
            name: "Fictional Two".to_owned(),
            up: false,
            last_ok: None
        }
    );
    node.set("http://127.0.0.1:1", Err(NodeError::NoSidecar));
    let status = monitor
        .run_round(&two_sources(), &node, T2)
        .expect("changes");
    assert_eq!(status.connection, Connection::Off);
}

#[test]
fn a_silent_source_keeps_the_time_of_its_last_answer() {
    let node = FakeNode::default();
    node.set("http://127.0.0.1:1", Ok(31_337));
    node.set("http://127.0.0.1:2", Ok(31_338));
    let monitor = NetMonitor::default();
    monitor
        .run_round(&two_sources(), &node, T1)
        .expect("changes");
    node.set("http://127.0.0.1:1", Err(NodeError::Network));
    node.set("http://127.0.0.1:2", Err(NodeError::Network));
    let status = monitor
        .run_round(&two_sources(), &node, T2)
        .expect("changes");
    assert_eq!(status.connection, Connection::Off);
    assert_eq!(status.networks[0].last_ok.as_deref(), Some(T1));
    assert!(!status.networks[0].up);
    assert_eq!(status.last_ok.as_deref(), Some(T1));
    assert_eq!(monitor.status(), status);
}

#[test]
fn before_any_answer_the_state_is_off_and_a_round_without_change_tells_nothing() {
    let monitor = NetMonitor::default();
    let first = monitor.status();
    assert_eq!(first.connection, Connection::Off);
    assert_eq!(first.last_ok, None);
    let node = FakeNode::default();
    let sources = two_sources();
    assert!(monitor.run_round(&sources, &node, T1).is_some());
    assert_eq!(monitor.run_round(&sources, &node, T2), None);
}

#[test]
fn the_monitor_wakes_on_a_check_and_ends_on_stop() {
    let monitor = NetMonitor::default();
    monitor.check_now();
    assert!(
        monitor.wait(Duration::from_secs(30)),
        "a check wakes it at once"
    );
    assert!(monitor.wait(Duration::from_millis(10)), "the period passes");
    monitor.stop();
    assert!(
        !monitor.wait(Duration::from_secs(30)),
        "a stopped monitor ends"
    );
}

fn stored_balance(database: &Database, network_key: &str, at: &str) {
    let wallet_id = Wallets::new(database.clone())
        .insert(NewWallet {
            profile_id: None,
            chain_key: "evm".to_owned(),
            address: format!("0x{:0>40}", at.len() + network_key.len()),
            secret_id: add_secret(database),
            origin: WalletOrigin::Generated,
            label: String::new(),
        })
        .expect("adds a wallet");
    Balances::new(database.clone())
        .write(
            &[BalanceUpdate {
                wallet_id,
                chain_key: network_key.to_owned(),
                asset: "ETH".to_owned(),
                amount_raw: "1".to_owned(),
                decimals: 18,
                keep_zero: true,
            }],
            at,
        )
        .expect("writes");
}

#[test]
fn a_source_carries_the_time_of_its_last_stored_data() {
    let database = memory_database();
    EvmChains::new(database.clone())
        .insert(NewEvmChain {
            label: "Fictional Local".to_owned(),
            chain_id: 31_337,
            rpc_url: "http://127.0.0.1:8546".to_owned(),
            symbol: "FICT".to_owned(),
        })
        .expect("adds");
    stored_balance(&database, "evm:1", T1);
    let sources = resolve_sources(Some(&database));
    let own = sources.last().expect("the own network");
    assert_eq!(sources[0].last_data.as_deref(), Some(T1));
    assert_eq!(sources[1].last_data, None, "BSC has no stored data");
    assert_eq!(own.last_data, None);
    assert_eq!(own.history_url, None);
    assert_eq!(own.network_key(), "evm:31337");
}

#[test]
fn after_a_restart_without_network_the_state_keeps_the_time_of_the_stored_data() {
    let mut sources = two_sources();
    sources[0].last_data = Some(T1.to_owned());
    let monitor = NetMonitor::default();
    let status = monitor
        .run_round(&sources, &FakeNode::default(), T2)
        .expect("changes");
    assert_eq!(status.connection, Connection::Off);
    assert_eq!(status.networks[0].last_ok.as_deref(), Some(T1));
    assert_eq!(status.networks[1].last_ok, None);
    assert_eq!(status.last_ok.as_deref(), Some(T1));
}

#[test]
fn a_fresh_answer_is_later_than_the_stored_data() {
    let mut sources = two_sources();
    sources[0].last_data = Some(T1.to_owned());
    let node = FakeNode::default();
    node.set("http://127.0.0.1:1", Ok(31_337));
    let status = NetMonitor::default()
        .run_round(&sources, &node, T2)
        .expect("changes");
    assert_eq!(status.networks[0].last_ok.as_deref(), Some(T2));
}

fn report(written: u32, failed: &[&str]) -> RefreshReport {
    RefreshReport {
        written,
        failed: failed.iter().map(|name| (*name).to_owned()).collect(),
    }
}

fn down(name: &str, at: Option<&str>) -> SourceStatus {
    SourceStatus {
        name: name.to_owned(),
        up: false,
        last_ok: at.map(str::to_owned),
    }
}

/// D02 (ADR 0048): a network the last refresh could not read stays «not responding» with the time of its last
/// data, even when it answers the chain id, until a refresh reads it again.
#[test]
fn a_network_the_refresh_could_not_read_stays_down_until_a_refresh_reads_it() {
    let node = FakeNode::default();
    node.set("http://127.0.0.1:1", Ok(31_337));
    node.set("http://127.0.0.1:2", Ok(31_338));
    let monitor = NetMonitor::default();
    let sources = two_sources();
    monitor.record_refresh(&sources, &report(1, &[]), T1);
    let partial = monitor
        .record_refresh(&sources, &report(1, &["Fictional Two"]), T2)
        .expect("tells");
    assert_eq!(partial.connection, Connection::Partial);
    assert_eq!(
        partial.networks,
        [up("Fictional One", T2), down("Fictional Two", Some(T1))]
    );
    let round = monitor.run_round(&sources, &node, "2026-11-19T10:07:00Z");
    let still = round.unwrap_or_else(|| monitor.status());
    assert!(
        !still.networks[1].up,
        "the chain id alone does not bring it back"
    );
    let read = monitor
        .record_refresh(&sources, &report(2, &[]), "2026-11-19T10:08:00Z")
        .expect("tells");
    assert_eq!(read.connection, Connection::Ok);
}

#[test]
fn the_rates_are_a_group_of_their_own_after_the_first_refresh() {
    let monitor = NetMonitor::default();
    let sources = two_sources();
    assert!(monitor.status().rates.is_empty(), "nothing asked yet");
    let none_read = monitor
        .record_refresh(
            &sources,
            &report(0, &["Fictional One", "Fictional Two"]),
            T1,
        )
        .expect("tells");
    assert!(
        none_read.rates.is_empty(),
        "no balance, so no price was asked"
    );
    let ok = monitor
        .record_refresh(&sources, &report(2, &[]), T1)
        .expect("tells");
    assert_eq!(ok.rates, [up("DefiLlama", T1)]);
    assert_eq!(ok.connection, Connection::Ok);
    let silent = monitor
        .record_refresh(&sources, &report(2, &["DefiLlama"]), T2)
        .expect("tells");
    assert_eq!(silent.rates, [down("DefiLlama", Some(T1))]);
    assert_eq!(silent.connection, Connection::Partial);
}

crate::commands::ton_data::silent_ton_node!(FakeNode);
crate::commands::cosmos_data::silent_cosmos_node!(FakeNode);
crate::commands::sui_data::silent_sui_node!(FakeNode);
