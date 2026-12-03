//! S02 criterion 1 (ADR 0097) with the real sidecar from source and a local JSON-RPC node: an own RPC with the key of
//! its service is checked through the sidecar, stored, and becomes the address the core reads Ethereum from; the
//! monitor finds it answering, and the sidecar's gate counts the requests to its host. No public network.

mod common;

use common::Scratch;
use common::evm::{LocalNode, node_of, opened_vault, tapped_sidecar};
use obsyd_core::commands::{
    CheckedSource, NetMonitor, SourceDraft, SourceKeys, SourceMode, check_source_with,
    resolve_sources_with, save_source_with, source_answers, source_usage_of,
};
use serde_json::json;

// check:secrets-allow: a fictional key of the test, never a real one
const KEY: &str = "fictional-source-key-7";
const NOW: &str = "2026-12-03T10:00:00Z";

#[test]
fn an_own_rpc_with_a_key_is_checked_through_the_sidecar_and_becomes_the_source_of_the_network() {
    let scratch = Scratch::new();
    let vault = opened_vault(&scratch);
    let (sidecar, _) = tapped_sidecar();
    let node = node_of(&sidecar);
    let local = LocalNode::of_chain(1);
    let slot = CheckedSource::default();
    let keys = SourceKeys::default();
    let draft = SourceDraft {
        network: "evm:1".to_owned(),
        mode: SourceMode::Custom,
        rpc_url: Some(format!("{}/{{key}}", local.url)),
        api_key: Some(KEY.to_owned()),
    };
    let ask = |source: &obsyd_core::commands::Source| source_answers(&node, source);
    let checked = check_source_with(&vault, &ask, &slot, &keys, draft)
        .0
        .expect("answers");
    assert!(checked.reply_ms < 10_000);
    vault
        .call(|v| Ok(save_source_with(v, &slot, &keys)))
        .0
        .expect("calls")
        .expect("saves");
    let database = vault
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("opens");
    let sources = resolve_sources_with(Some(&database), &keys);
    let ethereum = sources
        .iter()
        .find(|s| s.name == "Ethereum")
        .expect("listed");
    assert_eq!(ethereum.rpc_url, format!("{}/{KEY}", local.url));

    let monitor = NetMonitor::default();
    monitor.run_round(std::slice::from_ref(ethereum), &node, NOW);
    let status = monitor.status();
    assert!(status.networks[0].up, "the own RPC answers");
    assert!(monitor.reply_ms("Ethereum").is_some());

    let usage = source_usage_of(
        &sidecar
            .call("net.usage", json!({}), std::time::Duration::from_secs(10))
            .expect("answers"),
    );
    let host = local.url.trim_start_matches("http://").to_owned();
    let counted = usage
        .iter()
        .find(|u| u.host == host)
        .expect("the gate counted the node");
    assert!(counted.used >= 2, "{counted:?}");
    assert_eq!(counted.limit, None, "a node on this machine has no budget");
}
