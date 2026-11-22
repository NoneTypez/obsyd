//! What the core sends to the sidecar for Sui data, and which answers it refuses (N07, ADR 0058).

use std::sync::Mutex;

use serde_json::{Value, json};

use super::SuiNode;
use super::node::{SuiBalances, SuiCoinChange, SuiPage, SuiTx};
use crate::commands::{NodeError, SidecarNode};
use crate::sidecar::SidecarError;

const WALLET: &str = "0x304af458e90e97c841685b8cbbc59b909f3e2cf150df590ada4c81452c29737d";
const USDC: &str = "0xdba34672e30cb065b1f93e3ab55318768fd6fef66c15942c9f7cb846e2f900e7::usdc::USDC";
const API: &str = "http://127.0.0.1:1/graphql";
const DIGEST: &str = "3JF3sEqM796hk5WFqA6EtmEwJQ9quALszsfJyvXNQKy3";

fn answering(reply: Value) -> SidecarNode<impl Fn(&str, Value) -> Result<Value, SidecarError>> {
    SidecarNode(move |_: &str, _: Value| Ok(reply.clone()))
}

fn item(sui: &str, gas: Value, coins: Value) -> Value {
    json!({ "digest": DIGEST, "time": 1_795_000_000, "failed": false, "gas": gas, "sui": sui, "coins": coins })
}

type Seen = Mutex<Vec<(String, Value)>>;

/// A sidecar that keeps every question and answers each with a fixed reply; a history question without coins gets no
/// coin changes.
fn recording(seen: &Seen) -> SidecarNode<impl Fn(&str, Value) -> Result<Value, SidecarError> + '_> {
    SidecarNode(move |method: &str, params: Value| {
        let asked_usdc = params["coins"].as_array().is_some_and(|c| !c.is_empty());
        let changes = if asked_usdc {
            json!([{ "coin": USDC, "change": "-5" }])
        } else {
            json!([])
        };
        seen.lock().expect("lock").push((method.to_owned(), params));
        Ok(match method {
            "sui.network" => json!({ "chain": super::MAINNET_CHAIN }),
            "sui.balances" => json!({ "sui": ["4250000000"], "coins": [["18500000"]] }),
            _ => json!({
                "items": [item("-1001747880", json!("1747880"), changes)],
                "next": "AAAB+/="
            }),
        })
    })
}

#[test]
fn every_question_names_the_service_and_public_data_only() {
    let seen = Mutex::new(Vec::new());
    let node = recording(&seen);
    let coins = [USDC.to_owned()];
    assert_eq!(node.sui_network(API), Ok(super::MAINNET_CHAIN.to_owned()));
    assert_eq!(
        node.sui_balances(API, &[WALLET.to_owned()], &coins),
        Ok(SuiBalances {
            sui: vec![4_250_000_000],
            coins: vec![vec![18_500_000]],
        })
    );
    assert_eq!(
        node.sui_history(API, WALLET, &coins, Some("AAAA")),
        Ok(SuiPage {
            items: vec![SuiTx {
                digest: DIGEST.to_owned(),
                time: 1_795_000_000,
                failed: false,
                gas: Some(1_747_880),
                sui: -1_001_747_880,
                coins: vec![SuiCoinChange {
                    coin: USDC.to_owned(),
                    change: -5,
                }],
            }],
            next: Some("AAAB+/=".to_owned()),
        })
    );
    node.sui_history(API, WALLET, &[], None).expect("answers");
    assert_eq!(
        *seen.lock().expect("lock"),
        [
            ("sui.network".to_owned(), json!({ "apiUrl": API })),
            (
                "sui.balances".to_owned(),
                json!({ "apiUrl": API, "addresses": [WALLET], "coins": [USDC] })
            ),
            (
                "sui.history".to_owned(),
                json!({ "apiUrl": API, "address": WALLET, "coins": [USDC], "cursor": "AAAA" })
            ),
            (
                "sui.history".to_owned(),
                json!({ "apiUrl": API, "address": WALLET, "coins": [], "cursor": null })
            ),
        ]
    );
}

#[test]
fn a_balance_answer_of_another_length_or_shape_is_a_network_failure() {
    let two = [WALLET.to_owned(), WALLET.to_owned()];
    let coins = [USDC.to_owned()];
    for reply in [
        json!({ "sui": ["1"], "coins": [["1"], ["1"]] }),
        json!({ "sui": ["1", "2"], "coins": [["1"]] }),
        json!({ "sui": ["1", "2"], "coins": [["1"], []] }),
        json!({ "sui": ["1", "-2"], "coins": [["1"], ["1"]] }),
        json!({ "sui": ["1", 2], "coins": [["1"], ["1"]] }),
        json!({ "sui": ["1", "99999999999999999999999999999999999999999"], "coins": [["1"], ["1"]] }),
        json!({ "sui": ["1", "2"] }),
    ] {
        assert_eq!(
            answering(reply.clone()).sui_balances(API, &two, &coins),
            Err(NodeError::Network),
            "{reply}"
        );
    }
}

#[test]
fn a_malformed_history_page_is_a_network_failure() {
    let page = |items: Value, next: Value| json!({ "items": items, "next": next });
    let none = json!([]);
    let mut short = item("1", Value::Null, none.clone());
    short["digest"] = json!("0OIl");
    let mut untimed = item("1", Value::Null, none.clone());
    untimed["time"] = json!("soon");
    let unasked = json!([{ "coin": "0x2::other::OTHER", "change": "1" }]);
    let coins = [USDC.to_owned()];
    for reply in [
        page(json!([short]), Value::Null),
        page(json!([untimed]), Value::Null),
        page(json!([item("1.5", Value::Null, none.clone())]), Value::Null),
        page(json!([item("1", json!(5), none.clone())]), Value::Null),
        page(
            json!([item("1", json!("99999999999999999999"), none.clone())]),
            Value::Null,
        ),
        page(json!([item("1", Value::Null, unasked)]), Value::Null),
        page(json!([]), json!("")),
        page(json!([]), json!("not a cursor!")),
        page(json!([]), json!(2)),
        json!({ "next": null }),
    ] {
        assert_eq!(
            answering(reply.clone()).sui_history(API, WALLET, &coins, None),
            Err(NodeError::Network),
            "{reply}"
        );
    }
}

#[test]
fn a_chain_that_is_not_text_is_a_network_failure() {
    assert_eq!(
        answering(json!({ "chain": 4 })).sui_network(API),
        Err(NodeError::Network)
    );
}
