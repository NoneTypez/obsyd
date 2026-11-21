//! Criterion 3 of RN01a: the core reads the transaction itself and signs it only when it says what the claim says
//! (recipient, asset, amount, contract) and the addresses are on the run's allow list ([[04-Архитектура]], the
//! signing flow). A refusal signs nothing, counts nothing and leaves an event without the transaction data.

use super::testing::{Bench, RECIPIENT, SPENDER, TOKEN, claim, request, vector};
use super::*;
use crate::db::Runs;

fn allowed_run(bench: &mut Bench) -> String {
    let permit = bench.permit(&[
        "native-ethereum",
        "native-large-value",
        "token-transfer-arbitrum",
        "token-approve-optimism",
    ]);
    bench.approve(&permit)
}

/// Asserts the refusal, and that nothing was signed, counted or stored as spent; one event per refusal.
fn refused(bench: &Bench, run: &str, request: &SignRequest, expected: RunError) {
    let events_before = Runs::new(bench.database.clone())
        .events(run)
        .expect("reads")
        .len();
    assert_eq!(bench.sign(request).expect_err("refused"), expected);
    let tally = bench.book.tally(run).expect("the run goes on");
    assert_eq!(tally.actions(), 0);
    assert!(tally.spent().is_zero());
    let events = Runs::new(bench.database.clone())
        .events(run)
        .expect("reads");
    assert_eq!(events.len(), events_before + 1);
    let last = events.last().expect("an event");
    assert_eq!((last.level.as_str(), last.step.as_str()), ("warn", "sign"));
    assert!(
        !last.message.contains("0x"),
        "no address or data in the event"
    );
}

#[test]
fn a_matching_native_transfer_is_signed_exactly_as_viem_and_counted() {
    let mut bench = Bench::new();
    let run = allowed_run(&mut bench);
    let signed = bench
        .sign(&request(&bench, &run, "native-ethereum"))
        .expect("signs");
    assert_eq!(signed.raw, vector("native-ethereum").raw);
    let tally = bench.book.tally(&run).expect("active");
    assert_eq!(tally.actions(), 1);
    assert_eq!(
        tally.spent().to_text(),
        "1.89",
        "21 000 gas × 30 gwei × $3 000"
    );
    let record = Runs::new(bench.database.clone()).get(&run).expect("reads");
    assert_eq!(record.spent_usd, ("189".to_owned(), 2));
    assert_eq!(record.actions_done, 1);
}

#[test]
fn a_matching_token_transfer_and_approve_are_signed() {
    let mut bench = Bench::new();
    let run = allowed_run(&mut bench);
    for name in ["token-transfer-arbitrum", "token-approve-optimism"] {
        let signed = bench.sign(&request(&bench, &run, name)).expect(name);
        assert_eq!(signed.raw, vector(name).raw, "{name}");
    }
    assert_eq!(
        bench.book.tally(&run).expect("active").spent().to_text(),
        "10.35"
    );
}

#[test]
fn a_native_transfer_that_differs_from_its_claim_is_refused() {
    let mut bench = Bench::new();
    let run = allowed_run(&mut bench);
    let good = request(&bench, &run, "native-ethereum");
    let other = "0x4444444444444444444444444444444444444444";
    let mut cases = Vec::new();
    let mut to = good.clone();
    to.claim = claim(other, &good.tx.value, None);
    cases.push(to);
    let mut amount = good.clone();
    amount.claim = claim(RECIPIENT, "10000000000000001", None);
    cases.push(amount);
    let mut data = good.clone();
    data.tx.data = "0xa9059cbb".to_owned();
    cases.push(data);
    let mut asset = good.clone();
    asset.claim = claim(RECIPIENT, &good.tx.value, Some(TOKEN));
    cases.push(asset);
    for case in cases {
        refused(&bench, &run, &case, RunError::ClaimMismatch);
    }
}

#[test]
fn a_token_call_that_differs_from_its_claim_is_refused() {
    let mut bench = Bench::new();
    let run = allowed_run(&mut bench);
    let transfer = request(&bench, &run, "token-transfer-arbitrum");
    let mut amount = transfer.clone();
    amount.claim = claim(RECIPIENT, "25000001", Some(TOKEN));
    let mut recipient = transfer.clone();
    recipient.claim = claim(SPENDER, "25000000", Some(TOKEN));
    let mut contract = transfer.clone();
    contract.claim = claim(RECIPIENT, "25000000", Some(SPENDER));
    let mut value = transfer.clone();
    value.tx.value = "1".to_owned();
    let mut kind = transfer.clone();
    kind.kind = TxKind::Approve;
    let mut native = transfer.clone();
    native.kind = TxKind::Native;
    for case in [amount, recipient, contract, value, kind, native] {
        refused(&bench, &run, &case, RunError::ClaimMismatch);
    }
}

#[test]
fn a_wrong_network_wallet_or_run_is_refused() {
    let mut bench = Bench::new();
    let run = allowed_run(&mut bench);
    let good = request(&bench, &run, "native-ethereum");
    let mut network = good.clone();
    network.network = "evm:10".to_owned();
    refused(&bench, &run, &network, RunError::WrongNetwork);
    let mut outside = good.clone();
    outside.wallet_id = bench.wallet("native-zero-nonce-zero-tip");
    refused(&bench, &run, &outside, RunError::WalletNotInRun);
    let mut malformed = good.clone();
    malformed.tx.gas = "lots".to_owned();
    refused(&bench, &run, &malformed, RunError::Malformed);
    let mut unknown = good;
    unknown.run_id = crate::db::new_id();
    assert_eq!(
        bench.sign(&unknown).expect_err("refused"),
        RunError::UnknownRun
    );
}

#[test]
fn addresses_outside_the_allow_list_are_refused() {
    let mut bench = Bench::new();
    let mut permit = bench.permit(&["native-ethereum", "token-approve-optimism"]);
    permit
        .allow
        .retain(|entry| entry.chain_key != "evm:1" && entry.address != SPENDER);
    let run = bench.approve(&permit);
    refused(
        &bench,
        &run,
        &request(&bench, &run, "native-ethereum"),
        RunError::NotAllowlisted,
    );
    refused(
        &bench,
        &run,
        &request(&bench, &run, "token-approve-optimism"),
        RunError::NotAllowlisted,
    );
}

#[test]
fn a_network_without_a_price_of_its_coin_is_refused() {
    let mut bench = Bench::new();
    let run = allowed_run(&mut bench);
    refused(
        &bench,
        &run,
        &request(&bench, &run, "native-large-value"),
        RunError::NoPrice,
    );
}
