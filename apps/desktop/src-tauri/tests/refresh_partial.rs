//! D02 criteria 1–2 (ADR 0048) with the real sidecar from source and two local nodes: one network falls silent.
//! The refresh writes the network that answers, names the silent one, and the connection state turns «Partial»
//! with the silent network «not responding» at the time of its last data. No public network.

mod common;

use common::Scratch;
use common::evm::{BALANCE_WEI, LocalNode, node_of, opened_vault, tapped_sidecar};
use obsyd_core::commands::{
    ChainKey, Connection, GenerateWallets, NetMonitor, Source, SourceKind, generate_with,
    refresh_balances_with,
};
use obsyd_core::db::Balances;

const T1: &str = "2026-11-21T10:00:00Z";
const T2: &str = "2026-11-21T10:05:00Z";

fn source(name: &str, chain_id: u64, node: &LocalNode) -> Source {
    Source {
        name: name.to_owned(),
        chain_id,
        rpc_url: node.url.clone(),
        symbol: "FICT".to_owned(),
        history_url: None,
        last_data: None,
        kind: SourceKind::Evm,
    }
}

#[test]
fn a_silent_network_is_named_and_shown_down_while_the_other_one_is_written() {
    let scratch = Scratch::new();
    let vault = opened_vault(&scratch);
    let (sidecar, _) = tapped_sidecar();
    let node = node_of(&sidecar);
    let one = LocalNode::of_chain(31_337);
    let two = LocalNode::of_chain(31_338);
    let sources = [
        source("Fictional One", 31_337, &one),
        source("Fictional Two", 31_338, &two),
    ];
    let request = GenerateWallets {
        chain: ChainKey::Evm,
        count: 1,
    };
    let wallet = vault
        .call(|v| Ok(generate_with(v, &request)))
        .0
        .expect("runs")
        .expect("generates")
        .remove(0);
    let monitor = NetMonitor::default();

    let both = refresh_balances_with(&vault, &node, &sources, None, T1)
        .0
        .expect("refreshes");
    assert!(both.failed.is_empty(), "{both:?}");
    monitor.record_refresh(&sources, &both, T1);

    two.silence();
    let partial = refresh_balances_with(&vault, &node, &sources, None, T2)
        .0
        .expect("refreshes");
    assert_eq!(partial.failed, ["Fictional Two"]);
    let status = monitor
        .record_refresh(&sources, &partial, T2)
        .expect("tells");
    assert_eq!(status.connection, Connection::Partial);
    assert!(status.networks[0].up);
    assert!(!status.networks[1].up);
    assert_eq!(
        status.networks[1].last_ok.as_deref(),
        Some(T1),
        "the time of its last data"
    );

    let db = vault
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("open");
    let stored: Vec<_> = Balances::new(db)
        .for_wallet(&wallet.id)
        .expect("reads")
        .into_iter()
        .map(|b| (b.chain_key, b.amount_raw, b.fetched_at))
        .collect();
    assert_eq!(
        stored,
        [
            (
                "evm:31337".to_owned(),
                BALANCE_WEI.to_owned(),
                T2.to_owned()
            ),
            (
                "evm:31338".to_owned(),
                BALANCE_WEI.to_owned(),
                T1.to_owned()
            ),
        ],
        "the silent network keeps its last data"
    );
}
