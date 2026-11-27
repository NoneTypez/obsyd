//! `sign_request` over protocol v1 (RN01a): the parameters as the sidecar sends them, the signed transaction back,
//! refusals as fixed codes that name no address, amount or key.

use std::sync::Arc;

use serde_json::{Value, json};

use super::testing::{Bench, vector};
use super::*;
use crate::sidecar::Handler;
use crate::sidecar::rpc::{ErrorCode, RpcError};

fn handler(bench: Arc<Bench>) -> RunSigningHandler {
    RunSigningHandler::new(move |request| bench.sign(&request))
}

fn params(run: &str, wallet: &str, amount: &str) -> Value {
    let tx = vector("native-ethereum").tx;
    json!({
        "runId": run,
        "walletId": wallet,
        "network": "evm:1",
        "kind": "native",
        "tx": {
            "chainId": tx.chain_id, "nonce": tx.nonce,
            "maxPriorityFeePerGas": tx.max_priority_fee_per_gas, "maxFeePerGas": tx.max_fee_per_gas,
            "gas": tx.gas, "to": tx.to, "value": tx.value, "data": tx.data,
        },
        "claim": {"recipient": tx.to, "amount": amount},
    })
}

fn bench_with_run() -> (Arc<Bench>, String, String) {
    let mut bench = Bench::new();
    let run = bench.approve(&bench.permit(&["native-ethereum"]));
    let wallet = bench.wallet("native-ethereum");
    (Arc::new(bench), run, wallet)
}

#[test]
fn a_valid_request_returns_the_signed_transaction_and_its_hash() {
    let (bench, run, wallet) = bench_with_run();
    let answer = handler(bench)
        .handle(
            SIGN_REQUEST_METHOD,
            params(&run, &wallet, "10000000000000000"),
        )
        .expect("signs");
    let vector = vector("native-ethereum");
    assert_eq!(answer["raw"], json!(vector.raw));
    assert!(answer["hash"].as_str().is_some_and(|hash| hash.len() == 66));
    let key_body = vector.key.trim_start_matches("0x").to_owned();
    assert!(
        !answer.to_string().contains(&key_body),
        "the key never leaves the core"
    );
}

#[test]
fn refusals_are_protocol_codes_with_fixed_texts() {
    let (bench, run, wallet) = bench_with_run();
    let handler = handler(bench);
    let refused = |params: Value| {
        handler
            .handle(SIGN_REQUEST_METHOD, params)
            .expect_err("refused")
    };
    let mismatch = refused(params(&run, &wallet, "1"));
    assert_eq!(mismatch, RpcError::new(ErrorCode::ClaimMismatch));
    assert!(!mismatch.message.contains("0x"));
    let unknown = refused(params(&crate::db::new_id(), &wallet, "1"));
    assert_eq!(unknown, RpcError::new(ErrorCode::RunNotAllowed));
    let mut extra = params(&run, &wallet, "1");
    extra["privateKey"] = json!("x");
    assert_eq!(refused(extra), RpcError::new(ErrorCode::InvalidParams));
    assert_eq!(
        handler.handle("sign_other", json!({})),
        Err(RpcError::new(ErrorCode::MethodNotFound))
    );
}

#[test]
fn every_refusal_maps_to_its_code() {
    use crate::limits::LimitHit;
    let cases = [
        (RunError::Locked, ErrorCode::Locked),
        (RunError::UnknownRun, ErrorCode::RunNotAllowed),
        (RunError::WalletNotInRun, ErrorCode::RunNotAllowed),
        (RunError::Stopped(LimitHit::Spend), ErrorCode::RunLimit),
        (RunError::Finished, ErrorCode::RunStopped),
        (RunError::WrongNetwork, ErrorCode::ClaimMismatch),
        (RunError::Malformed, ErrorCode::ClaimMismatch),
        (RunError::ClaimMismatch, ErrorCode::ClaimMismatch),
        (RunError::NotAllowlisted, ErrorCode::NotAllowlisted),
        (RunError::NoPrice, ErrorCode::NoPrice),
        (RunError::SigningFailed, ErrorCode::SigningFailed),
    ];
    for (error, expected) in cases {
        assert_eq!(handler::code(error), expected, "{error:?}");
    }
}
