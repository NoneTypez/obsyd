//! The data sources tab (S02, ST-03): each source with the gate's count of its host, the reply of a network, and a
//! host backed off after a 429.

use serde_json::json;

use super::details::SourceReason;
use super::{details_of, usage_of};
use crate::commands::net::{Connection, NetStatus, SourceStatus, resolve_sources};

fn status(name: &str, up: bool) -> SourceStatus {
    SourceStatus {
        name: name.to_owned(),
        up,
        last_ok: Some("2026-12-03T09:00:00Z".to_owned()),
    }
}

#[test]
fn each_source_takes_the_count_and_the_budget_of_its_host() {
    let net = NetStatus {
        connection: Connection::Partial,
        networks: vec![status("Ethereum", true), status("Sui", false)],
        exchanges: vec![status("Binance", true)],
        rates: vec![status("DefiLlama", true)],
        last_ok: None,
    };
    let usage = usage_of(&json!({ "hosts": [
        { "host": "ethereum-rpc.publicnode.com", "used": 41, "limit": 240, "limitedUntil": null },
        { "host": "graphql.mainnet.sui.io", "used": 30, "limit": 120, "limitedUntil": 1.7e12 },
        { "host": "api.binance.com", "used": 380, "limit": 600, "limitedUntil": null },
        { "host": "coins.llama.fi", "used": 6, "limit": 60, "limitedUntil": null }
    ]}));
    let details = details_of(
        &net,
        &resolve_sources(None),
        &|name| (name != "Sui").then_some(96),
        &|_| false,
        &usage,
    );
    let eth = &details.networks[0];
    assert_eq!(
        (
            eth.network.as_deref(),
            eth.reply_ms,
            eth.used,
            eth.limit,
            eth.reason
        ),
        (Some("evm:1"), Some(96), Some(41), Some(240), None)
    );
    let sui = &details.networks[1];
    assert_eq!(
        (sui.up, sui.reply_ms, sui.reason, sui.used),
        (false, None, Some(SourceReason::Rate), Some(30))
    );
    assert_eq!(
        (details.exchanges[0].used, details.exchanges[0].limit),
        (Some(380), Some(600))
    );
    assert_eq!(details.rates[0].used, Some(6));
}

#[test]
fn an_exchange_that_refused_the_key_reads_the_signature_reason() {
    let net = NetStatus {
        connection: Connection::Partial,
        networks: Vec::new(),
        exchanges: vec![
            status("Binance", false),
            status("OKX", false),
            status("Bybit", true),
        ],
        rates: Vec::new(),
        last_ok: None,
    };
    // OKX refused the key and its host is also backed off: the refusal says more.
    let usage = usage_of(&json!({ "hosts": [
        { "host": "www.okx.com", "used": 3, "limit": 600, "limitedUntil": 1.7e12 }
    ]}));
    let refused = |name: &str| matches!(name, "OKX" | "Bybit");
    let details = details_of(&net, &[], &|_| None, &refused, &usage);
    let reasons: Vec<_> = details.exchanges.iter().map(|d| d.reason).collect();
    assert_eq!(reasons, [None, Some(SourceReason::Sign), None]);
}

#[test]
fn a_malformed_answer_of_the_gate_counts_nothing() {
    assert!(usage_of(&json!({ "hosts": "x" })).is_empty());
    assert!(usage_of(&json!(null)).is_empty());
}
