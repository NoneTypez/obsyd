//! RN03b criteria 1 and 2 in the core: a trial holds no key and is no run — `sign_request` with its id signs nothing —
//! and its estimate is the worst case a run would count (gas × maxFeePerGas × price, the value of a call), exact.

use super::testing::{Bench, RECIPIENT, allow_all, claim, request, vector};
use super::*;
use crate::db::{ItemStatus, Runs, decimal};
use crate::limits::Usd;

/// The worst-case fee of a vector in USD at $3 000 a coin.
fn worst_case(name: &str) -> Usd {
    let tx = vector(name).tx;
    let wei = decimal::multiply(&tx.gas, 0, &tx.max_fee_per_gas, 0).expect("wei");
    let (raw, scale) = decimal::multiply(&wei.0, 18, "3000", 0).expect("usd");
    Usd::from_raw(&raw, scale).expect("a sum")
}

fn trial_of(bench: &Bench, names: &[&str]) -> String {
    let targets: Vec<TrialWallet> = names
        .iter()
        .map(|name| TrialWallet {
            wallet_id: bench.wallet(name),
            address: String::new(),
        })
        .collect();
    bench.trials.open(&allow_all(), &targets).expect("opens")
}

#[test]
fn an_estimate_is_the_worst_case_fee_and_signs_nothing() {
    let bench = Bench::new();
    let trial = trial_of(&bench, &["native-ethereum"]);
    let item = bench.trials.start_next(&trial).expect("a target");
    let request = request(&bench, &trial, "native-ethereum");
    let cost = bench
        .trials
        .estimate(&bench.pricing, &request)
        .expect("estimates");
    assert_eq!(cost, worst_case("native-ethereum"));
    // The same request is no run's: nothing can be signed with it.
    assert_eq!(bench.sign(&request), Err(RunError::UnknownRun));
    let view = bench.trials.view(&trial).expect("the trial");
    let target = &view.targets[0];
    assert_eq!(target.item.id, item.id);
    assert_eq!((&target.spend, &target.gas), (&cost, &cost));
    let tx = vector("native-ethereum").tx;
    let fee = decimal::multiply(&tx.gas, 0, &tx.max_fee_per_gas, 0).expect("wei");
    let need = decimal::add_decimals([(fee.0.as_str(), 0), (tx.value.as_str(), 0)].into_iter())
        .expect("a sum");
    assert_eq!(target.need.get("evm:1"), Some(&need));
    assert_eq!(
        Runs::new(bench.database.clone()).latest_id(),
        Ok(None),
        "a trial writes no run"
    );
}

#[test]
fn estimates_of_a_target_add_up_exactly() {
    let bench = Bench::new();
    let trial = trial_of(&bench, &["native-ethereum"]);
    bench.trials.start_next(&trial).expect("a target");
    let request = request(&bench, &trial, "native-ethereum");
    let once = bench
        .trials
        .estimate(&bench.pricing, &request)
        .expect("first");
    bench
        .trials
        .estimate(&bench.pricing, &request)
        .expect("second");
    let view = bench.trials.view(&trial).expect("the trial");
    assert_eq!(view.targets[0].spend, once.plus(&once));
}

#[test]
fn an_estimate_outside_the_allow_list_is_refused_and_counts_nothing() {
    let bench = Bench::new();
    let trial = bench
        .trials
        .open(
            &[],
            &[TrialWallet {
                wallet_id: bench.wallet("native-ethereum"),
                address: String::new(),
            }],
        )
        .expect("opens");
    bench.trials.start_next(&trial).expect("a target");
    let request = request(&bench, &trial, "native-ethereum");
    assert_eq!(
        bench.trials.estimate(&bench.pricing, &request),
        Err(RunError::NotAllowlisted)
    );
    let mismatch = SignRequest {
        claim: claim(RECIPIENT, "1", None),
        ..request
    };
    assert_eq!(
        bench.trials.estimate(&bench.pricing, &mismatch),
        Err(RunError::ClaimMismatch)
    );
    let view = bench.trials.view(&trial).expect("the trial");
    assert!(view.targets[0].spend.is_zero());
    assert!(view.targets[0].need.is_empty());
}

#[test]
fn only_the_wallet_of_the_target_in_flight_is_estimated() {
    let bench = Bench::new();
    let trial = trial_of(&bench, &["native-ethereum", "native-large-value"]);
    let waiting = request(&bench, &trial, "native-large-value");
    assert_eq!(
        bench.trials.estimate(&bench.pricing, &waiting),
        Err(RunError::WalletNotInRun),
        "no target in flight yet"
    );
    let first = bench.trials.start_next(&trial).expect("a target");
    assert_eq!(
        bench.trials.estimate(&bench.pricing, &waiting),
        Err(RunError::WalletNotInRun)
    );
    assert_eq!(
        bench
            .trials
            .item_in_flight(&trial, &first.id)
            .map(|i| i.status),
        Ok(ItemStatus::Running)
    );
    let view = bench.trials.view(&trial).expect("the trial");
    let second = view.targets[1].item.id.clone();
    assert_eq!(
        bench.trials.item_in_flight(&trial, &second),
        Err(RunError::ItemState)
    );
    assert_eq!(
        bench.trials.item_in_flight("another", &first.id),
        Err(RunError::UnknownRun)
    );
}

#[test]
fn a_cancelled_or_replaced_trial_estimates_nothing() {
    let bench = Bench::new();
    let trial = trial_of(&bench, &["native-ethereum"]);
    bench.trials.start_next(&trial).expect("a target");
    let request = request(&bench, &trial, "native-ethereum");
    bench.trials.cancel(&trial);
    assert!(!bench.trials.is_going(&trial));
    assert_eq!(
        bench.trials.estimate(&bench.pricing, &request),
        Err(RunError::Finished)
    );
    let newer = trial_of(&bench, &["native-ethereum"]);
    assert!(bench.trials.view(&trial).is_none(), "one trial at a time");
    assert!(bench.trials.is_going(&newer));
}

#[test]
fn a_target_ends_with_its_outcome_and_the_next_one_starts() {
    let bench = Bench::new();
    let trial = trial_of(&bench, &["native-ethereum", "native-large-value"]);
    let first = bench.trials.start_next(&trial).expect("first");
    bench
        .trials
        .end_target(&trial, &first.id, TrialOutcome::LowBalance);
    let second = bench.trials.start_next(&trial).expect("second");
    bench
        .trials
        .end_target(&trial, &second.id, TrialOutcome::Failed(Word::of("rpc")));
    assert!(bench.trials.start_next(&trial).is_none());
    let view = bench.trials.view(&trial).expect("the trial");
    assert_eq!(view.targets[0].outcome, TrialOutcome::LowBalance);
    assert_eq!(
        view.targets[1].outcome,
        TrialOutcome::Failed(Word::of("rpc"))
    );
    assert_eq!(view.done(), 2);
}

#[test]
fn estimate_request_answers_without_a_signature_and_refuses_with_the_codes_of_signing() {
    use crate::sidecar::Handler;
    use crate::sidecar::rpc::{ErrorCode, RpcError};
    use std::sync::Arc;

    let bench = Arc::new(Bench::new());
    let trial = trial_of(&bench, &["native-ethereum"]);
    bench.trials.start_next(&trial).expect("a target");
    let estimating = Arc::clone(&bench);
    let handler = TrialEstimateHandler::new(move |request| {
        estimating.trials.estimate(&estimating.pricing, &request)
    });
    let request = request(&bench, &trial, "native-ethereum");
    let tx = &request.tx;
    let params = serde_json::json!({
        "runId": trial,
        "walletId": request.wallet_id,
        "network": "evm:1",
        "kind": "native",
        "tx": {
            "chainId": tx.chain_id, "nonce": tx.nonce,
            "maxPriorityFeePerGas": tx.max_priority_fee_per_gas, "maxFeePerGas": tx.max_fee_per_gas,
            "gas": tx.gas, "to": tx.to, "value": tx.value, "data": tx.data,
        },
        "claim": {"recipient": tx.to, "amount": tx.value},
    });
    let answer = handler
        .handle(ESTIMATE_REQUEST_METHOD, params.clone())
        .expect("estimates");
    assert_eq!(answer, serde_json::Value::Null, "no signature, no hash");
    let mut other = params;
    other["claim"]["amount"] = serde_json::json!("1");
    assert_eq!(
        handler.handle(ESTIMATE_REQUEST_METHOD, other),
        Err(RpcError::new(ErrorCode::ClaimMismatch))
    );
    assert_eq!(
        handler.handle(SIGN_REQUEST_METHOD, serde_json::json!({})),
        Err(RpcError::new(ErrorCode::MethodNotFound))
    );
}
