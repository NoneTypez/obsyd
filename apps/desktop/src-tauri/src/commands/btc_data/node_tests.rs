//! What the core sends to the sidecar for Bitcoin data, and which answers it refuses (N03, ADR 0054).

use std::sync::Mutex;

use serde_json::{Value, json};

use super::node::BtcSums;
use super::{BitcoinNode, BtcTx};
use crate::commands::{NodeError, SidecarNode};
use crate::sidecar::SidecarError;

const WALLET: &str = "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4";
const API: &str = "http://127.0.0.1:1/api";

fn answering(reply: Value) -> SidecarNode<impl Fn(&str, Value) -> Result<Value, SidecarError>> {
    SidecarNode(move |_: &str, _: Value| Ok(reply.clone()))
}

fn txid(n: u8) -> String {
    format!("{n:02x}").repeat(32)
}

fn item(confirmed: bool, time: Value) -> Value {
    json!({ "txid": txid(1), "confirmed": confirmed, "time": time, "fee": "1000", "received": "10001", "spent": "0" })
}

#[test]
fn every_question_names_the_explorer_and_public_data_only() {
    let seen = Mutex::new(Vec::new());
    let node = SidecarNode(|method: &str, params: Value| {
        seen.lock().expect("lock").push((method.to_owned(), params));
        Ok(match method {
            "btc.tip" => json!({ "height": 976_940 }),
            "btc.balances" => {
                json!({ "balances": [{ "funded": "150000", "spent": "100000", "mempoolFunded": "20000", "mempoolSpent": "0" }] })
            }
            _ => json!({ "items": [], "next": null }),
        })
    });
    assert_eq!(node.tip(API), Ok(976_940));
    let sums = node
        .btc_balances(API, &[WALLET.to_owned()])
        .expect("answers");
    assert_eq!(
        sums,
        [BtcSums {
            funded: 150_000,
            spent: 100_000,
            mempool_funded: 20_000,
            mempool_spent: 0
        }]
    );
    assert_eq!(sums[0].total(), Some(70_000));
    let after = txid(0xab);
    node.btc_history(API, WALLET, Some(&after))
        .expect("answers");
    assert_eq!(
        seen.into_inner().expect("lock"),
        [
            ("btc.tip".to_owned(), json!({ "apiUrl": API })),
            (
                "btc.balances".to_owned(),
                json!({ "apiUrl": API, "addresses": [WALLET] })
            ),
            (
                "btc.history".to_owned(),
                json!({ "apiUrl": API, "address": WALLET, "after": after })
            ),
        ]
    );
}

#[test]
fn a_history_page_is_read_with_its_cursor() {
    let reply = json!({ "items": [item(false, Value::Null), item(true, json!(1_795_000_000))], "next": txid(2) });
    let page = answering(reply)
        .btc_history(API, WALLET, None)
        .expect("answers");
    assert_eq!(
        page.items[1],
        BtcTx {
            txid: txid(1),
            confirmed: true,
            time: Some(1_795_000_000),
            fee: 1000,
            received: 10_001,
            spent: 0
        }
    );
    assert_eq!(page.items[0].time, None);
    assert_eq!(page.next, Some(txid(2)));
}

#[test]
fn a_malformed_answer_is_a_network_failure() {
    let bad_sums = [
        json!({ "balances": [] }),
        json!({ "balances": [{ "funded": "-1", "spent": "0", "mempoolFunded": "0", "mempoolSpent": "0" }] }),
        json!({ "balances": [{ "funded": "1e3", "spent": "0", "mempoolFunded": "0", "mempoolSpent": "0" }] }),
        json!({ "balances": [{ "funded": "99999999999999999999", "spent": "0", "mempoolFunded": "0", "mempoolSpent": "0" }] }),
    ];
    for reply in bad_sums {
        let result = answering(reply).btc_balances(API, &[WALLET.to_owned()]);
        assert_eq!(result.err(), Some(NodeError::Network));
    }
    let bad_pages = [
        json!({ "items": [item(true, Value::Null)], "next": null }),
        json!({ "items": [item(false, json!(5))], "next": null }),
        json!({ "items": [], "next": txid(0xab).to_uppercase() }),
        json!({ "items": [{ "txid": "../x", "confirmed": false, "time": null, "fee": "0", "received": "0", "spent": "0" }], "next": null }),
        json!({ "next": null }),
    ];
    for reply in bad_pages {
        let result = answering(reply).btc_history(API, WALLET, None);
        assert_eq!(result.err(), Some(NodeError::Network));
    }
    assert_eq!(
        answering(json!({ "height": "x" })).tip(API),
        Err(NodeError::Network)
    );
}

#[test]
fn spending_more_than_was_funded_has_no_total() {
    let sums = BtcSums {
        funded: 5,
        spent: 10,
        mempool_funded: 0,
        mempool_spent: 0,
    };
    assert_eq!(sums.total(), None);
}
