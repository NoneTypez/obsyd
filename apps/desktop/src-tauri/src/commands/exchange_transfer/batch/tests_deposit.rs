//! A batch of deposits (B01, ADR 0067): the preview leaves out a wallet without its own deposit address and never
//! gives it another one (criterion 2); a cancel stops the queue and a resume sends exactly what was left
//! (criterion 1); a sidecar that swaps the recipients of two wallets gets no signature; a transfer that was signed
//! but got no answer is not sent again; the spend limit counts the amounts.

use super::super::ExchangeTransferError as Error;
use super::super::TransferDirection::Deposit;
use super::super::testing::ADDRESSES;
use super::testing::{Bench, now};
use super::{
    BatchOpError, BatchOpStatus, BatchPhase, BatchSkipReason, BatchState, dry_run_with,
    preview_with, resume_with, start_with,
};
use crate::db::{RunStatus, Runs, Wallets};

fn address(bench: &Bench, at: usize) -> String {
    Wallets::new(bench.database.clone())
        .get(&bench.wallets[at])
        .expect("a wallet")
        .address
}

fn statuses(state: &BatchState) -> Vec<BatchOpStatus> {
    state.ops.iter().map(|op| op.status).collect()
}

const NONE: &dyn Fn(&BatchState) = &|_| {};

#[test]
fn the_preview_leaves_out_a_wallet_without_its_own_address_and_sends_nothing() {
    let bench = Bench::new();
    let node = bench.node();
    let request = bench.request(Deposit, 4, "0.1");
    let preview = preview_with(bench.vault(), &node, &request, now())
        .0
        .expect("a preview");
    assert_eq!(preview.ops.len(), 3);
    let recipients: Vec<&str> = preview.ops.iter().map(|op| op.to.as_str()).collect();
    assert_eq!(
        recipients,
        ADDRESSES.to_vec(),
        "each wallet pays its own address"
    );
    assert_eq!(preview.skipped.len(), 1);
    assert_eq!(preview.skipped[0].reason, BatchSkipReason::NoAddress);
    assert_eq!(
        (preview.recipients, preview.total_usd.raw.as_str()),
        (3, "900")
    );
    // 21 000 gas × 20 gwei × $3 000 = $1.26 a transfer.
    assert_eq!(
        (preview.fees_usd.raw.as_str(), preview.fees_usd.decimals),
        ("378", 2)
    );
    assert!(node.sends.lock().expect("sends").is_empty());
}

#[test]
fn a_wallet_that_cannot_pay_the_gas_is_left_out_and_a_refused_one_fails_the_dry_run() {
    let bench = Bench::new();
    let mut node = bench.node();
    node.low_gas.push(address(&bench, 0));
    node.refuse.push(address(&bench, 1));
    let dry = dry_run_with(
        bench.vault(),
        &node,
        &bench.request(Deposit, 3, "0.1"),
        now(),
    )
    .0
    .expect("a dry run");
    assert_eq!(dry.preview.skipped[0].reason, BatchSkipReason::LowGas);
    let errors: Vec<Option<BatchOpError>> = dry.rows.iter().map(|row| row.error).collect();
    assert_eq!(errors, vec![Some(BatchOpError::Reverted), None]);
    assert!(
        node.sends.lock().expect("sends").is_empty(),
        "nothing is signed or sent"
    );
}

#[test]
fn a_wrong_typed_number_sends_nothing_and_the_right_one_sends_every_operation() {
    let bench = Bench::new();
    let node = bench.node();
    let runner = bench.runner(&node, NONE);
    let request = bench.request(Deposit, 4, "0.1");
    assert_eq!(
        start_with(&runner, &request, 4).0,
        Err(Error::TypedMismatch)
    );
    assert!(node.sends.lock().expect("sends").is_empty());
    let state = start_with(&runner, &request, 3).0.expect("runs");
    assert_eq!(statuses(&state), vec![BatchOpStatus::Confirmed; 3]);
    assert_eq!(state.phase, BatchPhase::Done);
    let sends = node.sends.lock().expect("sends").clone();
    for (at, (wallet, recipient)) in sends.iter().enumerate() {
        assert_eq!(
            (wallet, recipient.as_str()),
            (&bench.wallets[at], ADDRESSES[at])
        );
    }
    let run = Runs::new(bench.database.clone())
        .latest_id()
        .expect("reads")
        .expect("a run");
    assert_eq!(
        Runs::new(bench.database.clone())
            .get(&run)
            .expect("reads")
            .status,
        RunStatus::Done
    );
}

#[test]
fn a_cancel_stops_the_queue_and_a_resume_sends_exactly_what_was_left() {
    let bench = Bench::new();
    let mut node = bench.node();
    node.cancel_after = Some(1);
    let runner = bench.runner(&node, NONE);
    let state = start_with(&runner, &bench.request(Deposit, 3, "0.1"), 3)
        .0
        .expect("runs");
    assert_eq!(
        statuses(&state),
        vec![
            BatchOpStatus::Confirmed,
            BatchOpStatus::Cancelled,
            BatchOpStatus::Cancelled
        ]
    );
    assert_eq!(state.phase, BatchPhase::Cancelled);
    let run = Runs::new(bench.database.clone())
        .latest_id()
        .expect("reads")
        .expect("a run");
    assert_eq!(
        Runs::new(bench.database.clone())
            .get(&run)
            .expect("reads")
            .status,
        RunStatus::Stopped
    );
    assert_eq!(resume_with(&runner, 3).0, Err(Error::TypedMismatch));
    let resumed = resume_with(&runner, 2).0.expect("resumes");
    assert_eq!(resumed.phase, BatchPhase::Done);
    let wallets: Vec<String> = node
        .sends
        .lock()
        .expect("sends")
        .iter()
        .map(|(w, _)| w.clone())
        .collect();
    assert_eq!(
        wallets,
        bench.wallets[..3].to_vec(),
        "each wallet once, in order"
    );
}

#[test]
fn a_sidecar_that_swaps_two_recipients_gets_no_signature() {
    let bench = Bench::new();
    let mut node = bench.node();
    node.swap = Some((bench.wallets[1].clone(), bench.wallets[0].clone()));
    let runner = bench.runner(&node, NONE);
    let state = start_with(&runner, &bench.request(Deposit, 3, "0.1"), 3)
        .0
        .expect("runs");
    assert_eq!(
        statuses(&state),
        vec![
            BatchOpStatus::Confirmed,
            BatchOpStatus::Failed,
            BatchOpStatus::Confirmed
        ]
    );
    assert_eq!(state.ops[1].error, Some(BatchOpError::Refused));
    assert_eq!(state.phase, BatchPhase::Partial);
    let paid: Vec<String> = node
        .sends
        .lock()
        .expect("sends")
        .iter()
        .map(|(_, r)| r.clone())
        .collect();
    assert_eq!(paid, vec![ADDRESSES[0].to_owned(), ADDRESSES[2].to_owned()]);
}

#[test]
fn a_signed_transfer_without_an_answer_is_looked_up_and_not_sent_again() {
    let bench = Bench::new();
    let mut node = bench.node();
    node.silent_after_sign.push(bench.wallets[1].clone());
    let runner = bench.runner(&node, NONE);
    let state = start_with(&runner, &bench.request(Deposit, 3, "0.1"), 3)
        .0
        .expect("runs");
    assert_eq!(state.ops[1].error, Some(BatchOpError::Unreachable));
    assert_eq!(state.phase, BatchPhase::Partial);
    let retried = resume_with(&runner, 1).0;
    // The network has the signed transfer: nothing is left to send.
    assert_eq!(retried, Err(Error::NothingToSend));
    let state = bench.batches.state().expect("a batch");
    assert_eq!(state.ops[1].status, BatchOpStatus::Confirmed);
    assert_eq!(
        node.sends.lock().expect("sends").len(),
        3,
        "the second wallet signed once"
    );
}

#[test]
fn the_spend_limit_counts_the_amounts_and_stops_the_queue() {
    let bench = Bench::new();
    let node = bench.node();
    let runner = bench.runner(&node, NONE);
    let mut request = bench.request(Deposit, 3, "0.1");
    // $300 + $1.26 gas (worst case $1.26) a transfer: the second one passes $500.
    request.limits.max_usd = "500".to_owned();
    let state = start_with(&runner, &request, 3).0.expect("runs");
    assert_eq!(statuses(&state)[0], BatchOpStatus::Confirmed);
    assert_eq!(state.ops[1].error, Some(BatchOpError::Limit));
    assert_eq!(state.phase, BatchPhase::Stopped);
    assert_eq!(node.sends.lock().expect("sends").len(), 1);
}
