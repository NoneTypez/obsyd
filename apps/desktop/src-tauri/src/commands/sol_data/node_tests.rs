//! What the core sends to the sidecar for Solana data, and which answers it refuses (N04, ADR 0055).

use std::sync::Mutex;

use serde_json::{Value, json};

use super::{SolBalances, SolTokenChange, SolTx, SolanaNode};
use crate::commands::{NodeError, SidecarNode};
use crate::sidecar::SidecarError;

const WALLET: &str = "FVen3X669xLzsi6N2V91DoiyzHzg1uAgqiT8jZ9nS96Z";
const TOKEN_ACCOUNT: &str = "586Z7H2vpX9qNhN2T4e9Utugie3ogjbxzGaMtM3E6HR5";
const USDC: &str = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const RPC: &str = "http://127.0.0.1:1";

fn answering(reply: Value) -> SidecarNode<impl Fn(&str, Value) -> Result<Value, SidecarError>> {
    SidecarNode(move |_: &str, _: Value| Ok(reply.clone()))
}

/// A fictional signature: base58 of 64 bytes.
fn signature(n: u8) -> String {
    crate::vault::base58::encode(&[n.max(1); 64])
        .as_str()
        .to_owned()
}

fn item(sol: &str, fee: Value) -> Value {
    json!({ "signature": signature(1), "time": 1_795_000_000, "failed": false, "fee": fee, "sol": sol,
        "tokens": [{ "mint": USDC, "decimals": 6, "change": "-10000000" }] })
}

#[test]
fn every_question_names_the_node_and_public_data_only() {
    let seen = Mutex::new(Vec::new());
    let node = SidecarNode(|method: &str, params: Value| {
        seen.lock().expect("lock").push((method.to_owned(), params));
        Ok(match method {
            "sol.genesis" => json!({ "hash": super::MAINNET_GENESIS }),
            "sol.balances" => json!({ "native": ["1234567890"], "tokens": [["65000000"]] }),
            "sol.tokenAccounts" => json!({ "accounts": [TOKEN_ACCOUNT] }),
            _ => json!({ "items": [], "next": null }),
        })
    });
    assert_eq!(node.genesis(RPC).as_deref(), Ok(super::MAINNET_GENESIS));
    let mints = [USDC.to_owned()];
    let balances = node.sol_balances(RPC, &[WALLET.to_owned()], &mints);
    assert_eq!(
        balances,
        Ok(SolBalances {
            native: vec![1_234_567_890],
            tokens: vec![vec![65_000_000]],
        })
    );
    let accounts = node.sol_token_accounts(RPC, WALLET, &mints);
    assert_eq!(accounts, Ok(vec![TOKEN_ACCOUNT.to_owned()]));
    let before = signature(9);
    node.sol_history(RPC, TOKEN_ACCOUNT, WALLET, Some(&before))
        .expect("answers");
    assert_eq!(
        seen.into_inner().expect("lock"),
        [
            ("sol.genesis".to_owned(), json!({ "rpcUrl": RPC })),
            (
                "sol.balances".to_owned(),
                json!({ "rpcUrl": RPC, "addresses": [WALLET], "mints": [USDC] })
            ),
            (
                "sol.tokenAccounts".to_owned(),
                json!({ "rpcUrl": RPC, "owner": WALLET, "mints": [USDC] })
            ),
            (
                "sol.history".to_owned(),
                json!({ "rpcUrl": RPC, "address": TOKEN_ACCOUNT, "owner": WALLET, "before": before })
            ),
        ]
    );
}

#[test]
fn a_history_page_is_read_with_its_signed_changes_and_cursor() {
    let reply = json!({ "items": [item("-200005000", json!("5000")), item("7", Value::Null)], "next": signature(2) });
    let page = answering(reply)
        .sol_history(RPC, WALLET, WALLET, None)
        .expect("answers");
    assert_eq!(
        page.items[0],
        SolTx {
            signature: signature(1),
            time: 1_795_000_000,
            failed: false,
            fee: Some(5000),
            sol: -200_005_000,
            tokens: vec![SolTokenChange {
                mint: USDC.to_owned(),
                decimals: 6,
                change: -10_000_000
            }],
        }
    );
    assert_eq!((page.items[1].fee, page.items[1].sol), (None, 7));
    assert_eq!(page.next, Some(signature(2)));
}

#[test]
fn a_malformed_answer_is_a_network_failure() {
    let mints = [USDC.to_owned()];
    let wallets = [WALLET.to_owned()];
    let bad_balances = [
        json!({ "native": [], "tokens": [] }),
        json!({ "native": ["-1"], "tokens": [["0"]] }),
        json!({ "native": ["1e3"], "tokens": [["0"]] }),
        json!({ "native": ["99999999999999999999999"], "tokens": [["0"]] }),
        json!({ "native": ["1"], "tokens": [[]] }),
    ];
    for reply in bad_balances {
        let result = answering(reply).sol_balances(RPC, &wallets, &mints);
        assert_eq!(result.err(), Some(NodeError::Network));
    }
    let mut bad_mint = item("1", Value::Null);
    bad_mint["tokens"][0]["mint"] = json!("../x");
    let mut bad_signature = item("1", Value::Null);
    bad_signature["signature"] = json!("0xabc");
    let bad_pages = [
        json!({ "items": [item("1.5", Value::Null)], "next": null }),
        json!({ "items": [item("1", json!("-5"))], "next": null }),
        json!({ "items": [bad_mint], "next": null }),
        json!({ "items": [bad_signature], "next": null }),
        json!({ "items": [], "next": "not a signature" }),
        json!({ "next": null }),
    ];
    for reply in bad_pages {
        let result = answering(reply).sol_history(RPC, WALLET, WALLET, None);
        assert_eq!(result.err(), Some(NodeError::Network));
    }
    let not_an_address = answering(json!({ "accounts": ["../x"] }));
    assert_eq!(
        not_an_address.sol_token_accounts(RPC, WALLET, &mints),
        Err(NodeError::Network)
    );
    assert_eq!(
        answering(json!({ "hash": 5 })).genesis(RPC),
        Err(NodeError::Network)
    );
}
