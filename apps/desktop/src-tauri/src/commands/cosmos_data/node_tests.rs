//! What the core sends to the sidecar for Cosmos data, and which answers it refuses (N06, ADR 0057).

use std::sync::Mutex;

use serde_json::{Value, json};

use super::node::CosmosPage;
use super::{CosmosNode, CosmosTx, Feed};
use crate::commands::{NodeError, SidecarNode};
use crate::sidecar::SidecarError;

const WALLET: &str = "cosmos19rl4cm2hmr8afy4kldpxz3fka4jguq0auqdal4";
const API: &str = "http://127.0.0.1:1";

fn answering(reply: Value) -> SidecarNode<impl Fn(&str, Value) -> Result<Value, SidecarError>> {
    SidecarNode(move |_: &str, _: Value| Ok(reply.clone()))
}

fn item(atom: &str, fee: Value) -> Value {
    json!({ "hash": "ab".repeat(32), "time": 1_795_000_000, "failed": false, "fee": fee, "atom": atom })
}

#[test]
fn every_question_names_the_node_and_public_data_only() {
    let seen = Mutex::new(Vec::new());
    let node = SidecarNode(|method: &str, params: Value| {
        let next = params["page"].as_u64().map(|page| page + 1);
        seen.lock().expect("lock").push((method.to_owned(), params));
        Ok(match method {
            "cosmos.network" => json!({ "network": "cosmoshub-4" }),
            "cosmos.balances" => json!({ "uatom": ["12500000"] }),
            _ => json!({ "items": [item("-500000", json!("5000"))], "next": next }),
        })
    });
    assert_eq!(node.cosmos_network(API), Ok("cosmoshub-4".to_owned()));
    assert_eq!(
        node.cosmos_balances(API, &[WALLET.to_owned()]),
        Ok(vec![12_500_000])
    );
    assert_eq!(
        node.cosmos_history(API, WALLET, Feed::Spent, 2),
        Ok(CosmosPage {
            items: vec![CosmosTx {
                hash: "ab".repeat(32),
                time: 1_795_000_000,
                failed: false,
                fee: Some(5000),
                atom: -500_000,
            }],
            next: Some(3),
        })
    );
    node.cosmos_history(API, WALLET, Feed::Received, 1)
        .expect("answers");
    assert_eq!(
        seen.into_inner().expect("lock"),
        [
            ("cosmos.network".to_owned(), json!({ "apiUrl": API })),
            (
                "cosmos.balances".to_owned(),
                json!({ "apiUrl": API, "addresses": [WALLET] })
            ),
            (
                "cosmos.history".to_owned(),
                json!({ "apiUrl": API, "address": WALLET, "feed": "spent", "page": 2 })
            ),
            (
                "cosmos.history".to_owned(),
                json!({ "apiUrl": API, "address": WALLET, "feed": "received", "page": 1 })
            ),
        ]
    );
}

#[test]
fn a_balance_answer_of_another_length_or_shape_is_a_network_failure() {
    let two = [WALLET.to_owned(), WALLET.to_owned()];
    for reply in [
        json!({ "uatom": ["1"] }),
        json!({ "uatom": ["1", "-2"] }),
        json!({ "uatom": ["1", 2] }),
        json!({ "uatom": ["1", "99999999999999999999999999999999999999999"] }),
        json!({}),
    ] {
        assert_eq!(
            answering(reply.clone()).cosmos_balances(API, &two),
            Err(NodeError::Network),
            "{reply}"
        );
    }
}

#[test]
fn a_malformed_history_page_is_a_network_failure() {
    let page = |items: Value, next: Value| json!({ "items": items, "next": next });
    let mut short_hash = item("1", Value::Null);
    short_hash["hash"] = json!("ab");
    for reply in [
        page(json!([short_hash]), Value::Null),
        page(json!([item("1.5", Value::Null)]), Value::Null),
        page(json!([item("1", json!("-5"))]), Value::Null),
        page(json!([item("1", json!(5))]), Value::Null),
        page(json!([]), json!(0)),
        page(json!([]), json!(21)),
        page(json!([]), json!(3)),
        page(json!([]), json!("2")),
        json!({ "next": null }),
    ] {
        assert_eq!(
            answering(reply.clone()).cosmos_history(API, WALLET, Feed::Spent, 1),
            Err(NodeError::Network),
            "{reply}"
        );
    }
}

#[test]
fn a_chain_id_that_is_not_text_is_a_network_failure() {
    assert_eq!(
        answering(json!({ "network": 4 })).cosmos_network(API),
        Err(NodeError::Network)
    );
}
