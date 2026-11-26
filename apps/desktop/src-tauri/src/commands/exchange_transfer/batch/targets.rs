//! The targets of a batch's run (RN01b, ADR 0078): an operation's wallet is a target of the run; it starts its step
//! before the sending and ends as the sending did (taken: `sent`, done; refused or unanswered: failed with the
//! operation's error word). A stop of the run (a cancel, a limit, a lock) settles the targets it did not reach.

use super::BatchOpError;
use super::prepare::{PlannedOp, Route};
use super::queue::Runner;
use crate::db::Database;
use crate::runs::Word;

/// The step of an operation in its run's log.
pub(super) fn op_step(op: &PlannedOp) -> Word {
    match op.route {
        Route::Deposit { .. } => Word::of("deposit"),
        Route::Withdraw { .. } => Word::of("withdraw"),
    }
}

/// The error word of a failed operation's target.
pub(super) fn op_error(error: BatchOpError) -> Word {
    Word::of(match error {
        BatchOpError::LowGas => "low_gas",
        BatchOpError::LowBalance => "low_balance",
        BatchOpError::Reverted => "reverted",
        BatchOpError::Disabled => "disabled",
        BatchOpError::Rejected => "rejected",
        BatchOpError::Unreachable => "unreachable",
        BatchOpError::Refused => "refused",
        BatchOpError::Locked => "locked",
        BatchOpError::Limit => "limit",
    })
}

/// The target of the operation of `wallet` starts its step (RN01b).
pub(super) fn start_target(
    cx: &Runner<'_>,
    database: &Database,
    (run, wallet): (&str, &str),
    step: &Word,
) {
    if let Some(item) = cx.runs.item_of_wallet(run, wallet) {
        cx.runs
            .start_item(database, (run, &item), step, (cx.now)())
            .ok();
    }
}

/// The target of the operation of `wallet` ends as its sending did (RN01b); a stop of the run settles it instead.
pub(super) fn end_target(
    cx: &Runner<'_>,
    database: &Database,
    (run, wallet): (&str, &str),
    sent: (&Word, Option<BatchOpError>),
) {
    let (step, failure) = sent;
    let Some(item) = cx.runs.item_of_wallet(run, wallet) else {
        return;
    };
    let now = (cx.now)();
    if failure.is_none() {
        cx.runs.op_sent(database, (run, wallet), step, now);
    }
    let word = failure.map(op_error);
    cx.runs
        .finish_item(database, (run, &item), (step, word.as_ref()), now)
        .ok();
}
