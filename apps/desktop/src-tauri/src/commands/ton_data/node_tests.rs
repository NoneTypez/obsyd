//! What the core sends to the sidecar for TON data, and which answers it refuses (N05, ADR 0056).

use std::sync::Mutex;

use serde_json::{Value, json};

use super::{TonBalances, TonNode, TonTokenChange, TonTx};
use crate::commands::{NodeError, SidecarNode};
use crate::sidecar::SidecarError;

const WALLET: &str = "0:94a7ae12249e74e5d21d7201c31b5a03f0928c2d7a50ceee56ea52c57501ad03";
const USDT: &str = "0:b113a994b5024a16719f69139328eb759596c38a25f59028b146fecdc3621dfe";
const API: &str = "http://127.0.0.1:1/api/v3";

fn answering(reply: Value) -> SidecarNode<impl Fn(&str, Value) -> Result<Value, SidecarError>> {
    SidecarNode(move |_: &str, _: Value| Ok(reply.clone()))
}

fn item(ton: &str, fee: Value) -> Value {
    json!({ "hash": "ab".repeat(32), "time": 1_795_000_000, "failed": false, "fee": fee, "ton": ton,
        "tokens": [{ "master": USDT, "decimals": null, "change": "-10000000" }] })
}

#[test]
fn every_question_names_the_api_and_public_data_only() {
    let seen = Mutex::new(Vec::new());
    let node = SidecarNode(|method: &str, params: Value| {
        seen.lock().expect("lock").push((method.to_owned(), params));
        Ok(match method {
            "ton.network" => json!({ "globalId": -239 }),
            "ton.balances" => json!({ "native": ["3500000000"], "tokens": [["25000000"]] }),
            _ => json!({ "items": [], "next": null }),
        })
    });
    assert_eq!(node.network(API), Ok(-239));
    let balances = node.ton_balances(API, &[WALLET.to_owned()], &[USDT.to_owned()]);
    assert_eq!(
        balances,
        Ok(TonBalances {
            native: vec![3_500_000_000],
            tokens: vec![vec![25_000_000]],
        })
    );
    node.ton_history(API, WALLET, Some("Y3Vyc29y"))
        .expect("answers");
    assert_eq!(
        seen.into_inner().expect("lock"),
        [
            ("ton.network".to_owned(), json!({ "apiUrl": API })),
            (
                "ton.balances".to_owned(),
                json!({ "apiUrl": API, "addresses": [WALLET], "masters": [USDT] })
            ),
            (
                "ton.history".to_owned(),
                json!({ "apiUrl": API, "address": WALLET, "cursor": "Y3Vyc29y" })
            ),
        ]
    );
}

#[test]
fn a_page_reads_each_trace_exactly() {
    let node =
        answering(json!({ "items": [item("-1500000000", json!("2500000"))], "next": "Y3Vy" }));
    let page = node.ton_history(API, WALLET, None).expect("a page");
    assert_eq!(page.next.as_deref(), Some("Y3Vy"));
    assert_eq!(
        page.items,
        [TonTx {
            hash: "ab".repeat(32),
            time: 1_795_000_000,
            failed: false,
            fee: Some(2_500_000),
            ton: -1_500_000_000,
            tokens: vec![TonTokenChange {
                master: USDT.to_owned(),
                decimals: None,
                change: -10_000_000,
            }],
        }]
    );
}

#[test]
fn a_jetton_amount_may_pass_u64() {
    let big = "340282366920938463463374607431768211455"; // u128::MAX: a jetton may mint this much
    let node = answering(json!({ "native": ["0"], "tokens": [[big]] }));
    let balances = node.ton_balances(API, &[WALLET.to_owned()], &[USDT.to_owned()]);
    assert_eq!(balances.map(|b| b.tokens[0][0]), Ok(u128::MAX));
}

#[test]
fn malformed_answers_are_network_failures() {
    let wrong = [
        json!({ "native": ["1"], "tokens": [] }),
        json!({ "native": ["-1"], "tokens": [["0"]] }),
        json!({ "native": ["1.5"], "tokens": [["0"]] }),
        json!({ "native": [1], "tokens": [["0"]] }),
        json!({ "native": ["18446744073709551616"], "tokens": [["0"]] }),
    ];
    for reply in wrong {
        let asked =
            answering(reply.clone()).ton_balances(API, &[WALLET.to_owned()], &[USDT.to_owned()]);
        assert_eq!(asked, Err(NodeError::Network), "{reply}");
    }
    let pages = [
        json!({ "items": [{ "hash": "zz" }], "next": null }),
        json!({ "items": [item("12x", json!(null))], "next": null }),
        json!({ "items": [item("1", json!("-5"))], "next": null }),
        json!({ "items": [], "next": "has space" }),
        json!({ "items": [{ "hash": "ab".repeat(31), "time": 1, "failed": false, "fee": null, "ton": "0", "tokens": [] }], "next": null }),
        json!({ "items": [{ "hash": "ab".repeat(32), "time": 1, "failed": false, "fee": null, "ton": "0",
            "tokens": [{ "master": "EQ-not-raw", "decimals": null, "change": "1" }] }], "next": null }),
        json!({ "items": [{ "hash": "ab".repeat(32), "time": 1, "failed": false, "fee": null, "ton": "0",
            "tokens": [{ "master": USDT, "decimals": 300, "change": "1" }] }], "next": null }),
    ];
    for reply in pages {
        let asked = answering(reply.clone()).ton_history(API, WALLET, None);
        assert_eq!(asked, Err(NodeError::Network), "{reply}");
    }
    assert_eq!(
        answering(json!({ "globalId": "x" })).network(API),
        Err(NodeError::Network)
    );
}
