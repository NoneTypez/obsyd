//! What the core sends to the sidecar for balances and history, and which answers it refuses (N02, ADR 0038).

use std::sync::Mutex;

use serde_json::{Value, json};

use super::{Cursor, EvmDataNode, HistoryItems, HistoryKind};
use crate::commands::{NodeError, SidecarNode};
use crate::sidecar::SidecarError;

const WALLET: &str = "0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826";
const TOKEN: &str = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";

fn answering(reply: Value) -> SidecarNode<impl Fn(&str, Value) -> Result<Value, SidecarError>> {
    SidecarNode(move |_: &str, _: Value| Ok(reply.clone()))
}

fn balances_of(reply: Value) -> Result<super::BalancesReply, NodeError> {
    answering(reply).balances("http://x", &[WALLET.to_owned()], &[TOKEN.to_owned()])
}

#[test]
fn balances_ask_with_the_rpc_the_wallets_and_the_tokens_only() {
    let seen = Mutex::new(Vec::new());
    let node = SidecarNode(|method: &str, params: Value| {
        seen.lock().expect("lock").push((method.to_owned(), params));
        Ok(json!({ "native": ["5"], "tokens": [["7"]] }))
    });
    let reply = node
        .balances(
            "http://127.0.0.1:1",
            &[WALLET.to_owned()],
            &[TOKEN.to_owned()],
        )
        .expect("answers");
    assert_eq!(reply.native, [Some("5".to_owned())]);
    assert_eq!(reply.tokens, [vec![Some("7".to_owned())]]);
    assert_eq!(
        seen.into_inner().expect("lock"),
        [(
            "evm.balances".to_owned(),
            json!({ "rpcUrl": "http://127.0.0.1:1", "addresses": [WALLET], "tokens": [TOKEN] })
        )]
    );
}

#[test]
fn a_failed_single_call_is_none_and_a_malformed_answer_is_a_network_failure() {
    let partial = balances_of(json!({ "native": [null], "tokens": [[null]] })).expect("answers");
    assert_eq!(partial.native, [None]);
    for reply in [
        json!({ "native": ["5", "6"], "tokens": [["7"]] }),
        json!({ "native": ["5"], "tokens": [["7", "8"]] }),
        json!({ "native": ["5"], "tokens": [] }),
        json!({ "native": ["-5"], "tokens": [["7"]] }),
        json!({ "native": ["0x5"], "tokens": [["7"]] }),
        json!({ "native": [5], "tokens": [["7"]] }),
        json!({ "native": [""], "tokens": [["7"]] }),
        json!({ "native": ["5"] }),
        json!(null),
    ] {
        assert_eq!(
            balances_of(reply.clone()).err(),
            Some(NodeError::Network),
            "{reply}"
        );
    }
}

#[test]
fn history_asks_for_one_page_and_reads_its_items_and_cursor() {
    let seen = Mutex::new(Vec::new());
    let node = SidecarNode(|method: &str, params: Value| {
        seen.lock().expect("lock").push((method.to_owned(), params));
        Ok(json!({
            "items": [{ "hash": "0x01", "from": WALLET, "to": null, "value": "1", "fee": null,
                        "status": "ok", "timestamp": null }],
            "next": { "block_number": 108, "index": 3 }
        }))
    });
    let mut cursor = Cursor::new();
    cursor.insert("block_number".to_owned(), json!(110));
    let page = node
        .history(
            "https://explorer.example",
            WALLET,
            HistoryKind::Transactions,
            Some(&cursor),
        )
        .expect("answers");
    let HistoryItems::Transactions(items) = page.items else {
        panic!("transactions");
    };
    assert_eq!(items[0].to, None);
    assert_eq!(items[0].status.as_deref(), Some("ok"));
    assert_eq!(page.next.expect("a next page")["index"], json!(3));
    assert_eq!(
        seen.into_inner().expect("lock")[0],
        (
            "evm.history".to_owned(),
            json!({ "apiUrl": "https://explorer.example", "address": WALLET,
                    "kind": "transactions", "cursor": { "block_number": 110 } })
        )
    );
}

#[test]
fn transfers_are_read_by_their_own_fields_and_a_malformed_page_is_refused() {
    let transfer = json!({ "hash": "0x01", "from": WALLET, "to": WALLET, "value": "1", "decimals": "6",
                           "token": TOKEN, "timestamp": "2026-11-10T12:00:00.000000Z" });
    let node = answering(json!({ "items": [transfer], "next": null }));
    let page = node
        .history("https://x", WALLET, HistoryKind::TokenTransfers, None)
        .expect("answers");
    let HistoryItems::TokenTransfers(items) = page.items else {
        panic!("transfers");
    };
    assert_eq!(items[0].decimals.as_deref(), Some("6"));
    assert!(page.next.is_none());
    for reply in [
        json!({ "items": [{ "hash": 1 }], "next": null }),
        json!({ "items": [], "next": { "a": { "b": 1 } } }),
        json!({ "items": [], "next": [1] }),
        json!({ "next": null }),
    ] {
        let refused =
            answering(reply.clone()).history("https://x", WALLET, HistoryKind::Transactions, None);
        assert_eq!(refused.err(), Some(NodeError::Network), "{reply}");
    }
}
