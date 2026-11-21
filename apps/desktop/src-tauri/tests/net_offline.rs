//! X02 criterion 1 (ADR 0037): the network drops. A local node answers through the real sidecar, then falls
//! silent; the state turns «Not connected» and keeps the time of the last answer, the time of the last data.
//! No public network is used; the one test that asks the public default is ignored and run by hand.

mod common;

use common::evm::{CHAIN_ID, LocalNode, node_of, tapped_sidecar};
use obsyd_core::commands::{
    Connection, DEFAULT_SOURCES, NetMonitor, Source, SourceKind, resolve_sources,
};

const T1: &str = "2026-11-19T10:05:00Z";
const T2: &str = "2026-11-19T10:06:00Z";

#[test]
fn a_silent_network_turns_the_state_off_and_keeps_the_time_of_the_last_answer() {
    let local = LocalNode::start();
    let (sidecar, _) = tapped_sidecar();
    let node = node_of(&sidecar);
    let sources = [Source {
        name: "Fictional Local".to_owned(),
        chain_id: CHAIN_ID,
        rpc_url: local.url.clone(),
        symbol: "FICT".to_owned(),
        history_url: None,
        last_data: None,
        kind: SourceKind::Evm,
    }];
    let monitor = NetMonitor::default();

    let online = monitor
        .run_round(&sources, &node, T1)
        .expect("the first round tells");
    assert_eq!(online.connection, Connection::Ok);
    assert!(online.networks[0].up);
    assert_eq!(online.last_ok.as_deref(), Some(T1));

    local.silence();
    let offline = monitor
        .run_round(&sources, &node, T2)
        .expect("the drop tells");
    assert_eq!(offline.connection, Connection::Off);
    assert!(!offline.networks[0].up);
    assert_eq!(offline.networks[0].last_ok.as_deref(), Some(T1));
    assert_eq!(
        offline.last_ok.as_deref(),
        Some(T1),
        "the last data are from T1"
    );
    assert_eq!(monitor.status(), offline);
}

/// Criterion 2 by hand (it needs the internet): `cargo test -p obsyd-core --test net_offline -- --ignored`.
#[test]
#[ignore = "asks the public default RPC over the internet"]
fn the_public_default_answers_without_any_setup() {
    let (sidecar, _) = tapped_sidecar();
    let node = node_of(&sidecar);
    let sources = resolve_sources(None);
    assert_eq!(sources[0].rpc_url, DEFAULT_SOURCES[0].rpc_url);
    let status = NetMonitor::default()
        .run_round(&sources, &node, T1)
        .expect("tells");
    println!("{status:?}");
    assert_eq!(status.connection, Connection::Ok);
}
