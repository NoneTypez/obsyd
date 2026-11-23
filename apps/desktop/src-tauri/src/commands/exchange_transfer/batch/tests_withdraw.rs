//! A batch of withdrawals (B01, ADR 0067; Q80 items 2 and 3): the exchange's fee, minimum and step shape the
//! operations; what the account holds is checked with the fees; a request that got no answer is looked up in the
//! history before a retry — found, it is not asked again; not found, it is asked again with the same request id.

use super::super::ExchangeTransferError as Error;
use super::super::TransferDirection::Withdraw;
use super::testing::{Bench, now};
use super::{
    BatchOpError, BatchOpStatus, BatchPhase, BatchSkipReason, BatchState, dry_run_with,
    preview_with, resume_with, start_with,
};
use crate::db::{RunStatus, Runs, Wallets};

const NONE: &dyn Fn(&BatchState) = &|_| {};

fn address(bench: &Bench, at: usize) -> String {
    Wallets::new(bench.database.clone())
        .get(&bench.wallets[at])
        .expect("a wallet")
        .address
}

fn statuses(state: &BatchState) -> Vec<BatchOpStatus> {
    state.ops.iter().map(|op| op.status).collect()
}

#[test]
fn the_preview_pays_each_wallet_its_own_address_with_the_exchange_fee() {
    let bench = Bench::new();
    let node = bench.node();
    let request = bench.request(Withdraw, 3, "0.5");
    let preview = preview_with(bench.vault(), &node, &request, now())
        .0
        .expect("a preview");
    let to: Vec<String> = preview.ops.iter().map(|op| op.to.clone()).collect();
    assert_eq!(to, (0..3).map(|at| address(&bench, at)).collect::<Vec<_>>());
    assert_eq!(preview.ops[0].from, "Binance \u{b7} Main account");
    // The fee is 0.0001 ETH at $3 000.
    let fee = &preview.ops[0].fee_usd;
    assert_eq!((fee.raw.as_str(), fee.decimals), ("3", 1));
    assert_eq!(preview.total_usd.raw, "4500");
    assert!(node.withdrawals.lock().expect("w").is_empty());
}

#[test]
fn the_minimum_leaves_out_and_the_account_balance_with_fees_fails_the_dry_run() {
    let bench = Bench::new();
    let node = bench.node();
    let low = preview_with(
        bench.vault(),
        &node,
        &bench.request(Withdraw, 3, "0.0005"),
        now(),
    )
    .0
    .expect("a preview");
    assert!(low.ops.is_empty());
    assert!(
        low.skipped
            .iter()
            .all(|skip| skip.reason == BatchSkipReason::BelowMinimum)
    );
    // 1 ETH three times with 0.0001 of fee each is more than the 2.5 the account holds.
    let request = bench.request(Withdraw, 3, "1");
    let dry = dry_run_with(bench.vault(), &node, &request, now())
        .0
        .expect("a dry run");
    let errors: Vec<Option<BatchOpError>> = dry.rows.iter().map(|row| row.error).collect();
    assert_eq!(errors, vec![None, None, Some(BatchOpError::LowBalance)]);
}

#[test]
fn every_withdrawal_goes_once_with_its_own_request_id_and_is_confirmed() {
    let bench = Bench::new();
    let node = bench.node();
    let runner = bench.runner(&node, NONE);
    let state = start_with(&runner, &bench.request(Withdraw, 3, "0.5"), 3)
        .0
        .expect("runs");
    assert_eq!(statuses(&state), vec![BatchOpStatus::Confirmed; 3]);
    let asked = node.withdrawals.lock().expect("w").clone();
    let mut ids: Vec<&str> = asked.iter().map(|call| call.client_id.as_str()).collect();
    ids.dedup();
    assert_eq!(ids.len(), 3);
    let run = Runs::new(bench.database.clone())
        .latest_id()
        .expect("reads")
        .expect("a run");
    let record = Runs::new(bench.database.clone()).get(&run).expect("reads");
    assert_eq!((record.status, record.actions_done), (RunStatus::Done, 3));
}

#[test]
fn a_withdrawal_the_exchange_took_without_an_answer_is_not_asked_again() {
    let bench = Bench::new();
    let node = bench.node();
    node.withdraw_silent
        .lock()
        .expect("s")
        .push((true, address(&bench, 1)));
    let runner = bench.runner(&node, NONE);
    let state = start_with(&runner, &bench.request(Withdraw, 3, "0.5"), 3)
        .0
        .expect("runs");
    assert_eq!(state.ops[1].error, Some(BatchOpError::Unreachable));
    assert_eq!(state.phase, BatchPhase::Partial);
    assert_eq!(resume_with(&runner, 1).0, Err(Error::NothingToSend));
    let state = bench.batches.state().expect("a batch");
    assert_eq!(state.ops[1].status, BatchOpStatus::Confirmed);
    assert_eq!(node.withdrawals.lock().expect("w").len(), 3);
}

#[test]
fn a_withdrawal_the_exchange_never_took_is_asked_again_with_the_same_request_id() {
    let bench = Bench::new();
    let node = bench.node();
    node.withdraw_silent
        .lock()
        .expect("s")
        .push((false, address(&bench, 2)));
    let runner = bench.runner(&node, NONE);
    let state = start_with(&runner, &bench.request(Withdraw, 3, "0.5"), 3)
        .0
        .expect("runs");
    assert_eq!(state.ops[2].status, BatchOpStatus::Failed);
    let retried = resume_with(&runner, 1).0.expect("retries");
    assert_eq!(retried.phase, BatchPhase::Done);
    let asked = node.withdrawals.lock().expect("w").clone();
    let third: Vec<&str> = asked
        .iter()
        .filter(|call| call.address == address(&bench, 2))
        .map(|call| call.client_id.as_str())
        .collect();
    assert_eq!(third.len(), 2);
    assert_eq!(third[0], third[1]);
}

#[test]
fn a_cancelled_batch_of_withdrawals_ends_its_run() {
    let bench = Bench::new();
    let mut node = bench.node();
    node.cancel_after = Some(1);
    let runner = bench.runner(&node, NONE);
    let state = start_with(&runner, &bench.request(Withdraw, 3, "0.5"), 3)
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
    let run = Runs::new(bench.database.clone())
        .latest_id()
        .expect("reads")
        .expect("a run");
    let record = Runs::new(bench.database.clone()).get(&run).expect("reads");
    assert_eq!(record.status, RunStatus::Stopped);
    assert_eq!(node.withdrawals.lock().expect("w").len(), 1);
}
