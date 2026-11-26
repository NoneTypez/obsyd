//! Sending the operations of a batch (B01, ADR 0067). One run permits exactly the operations to send, within what is
//! left of the batch's limits; they go one after another. «Cancel batch» stops the queue before the next one and
//! ends the run; a locked vault stops it the same way (an exchange cannot be signed for then); a limit the core hits
//! stops it at that limit. A failed operation does not stop the others. The log gets counts, never an address.

use super::super::ExchangeTransferError as Error;
use super::super::node::WithdrawCall;
use super::super::scope::Events;
use super::prepare::{PlannedOp, Route};
use super::queue::{Batch, Runner};
use super::top_up::{top_up_first, with_top_up};
use super::{BatchOpError, BatchOpStatus, BatchPhase, BatchState, TransferDirection};
use crate::commands::spot::math::{Amount, cmp, minus, parse, text};
use crate::commands::transfer::{RunRef, SendError};
use crate::db::{ActivityLog, Database};
use crate::limits::LimitInput;
use crate::runs::{
    Payout, PermittedTransfer, PermittedWithdrawal, RunError, TransferAsset, Word,
};
use crate::signer::exchange::{Decimal, ExchangeId, takes_client_id};

/// How the queue ended its loop.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum End {
    Through,
    Cancelled,
    Locked,
    Limit,
}

/// What is left of the batch's limits after what it has sent.
fn remaining(batch: &Batch) -> Result<LimitInput, Error> {
    let max = batch
        .limits
        .max_usd
        .as_deref()
        .and_then(parse)
        .ok_or(Error::BadLimits)?;
    let spent = batch.spent();
    let (raw, decimals) = spent.raw();
    let left: Amount = minus(&max, &(raw.to_owned(), decimals));
    if cmp(&left, &("0".to_owned(), 0)).is_le() {
        return Err(Error::BadLimits);
    }
    let sent = batch
        .items
        .iter()
        .filter(|item| item.sent.is_some())
        .count();
    let actions = batch.limits.max_actions.unwrap_or(0);
    let actions = actions.saturating_sub(u32::try_from(sent).unwrap_or(u32::MAX));
    if actions == 0 {
        return Err(Error::BadLimits);
    }
    Ok(LimitInput {
        max_usd: Some(text(&left)),
        max_actions: Some(actions),
        hours: batch.limits.hours,
    })
}

fn from_run(error: RunError) -> Error {
    match error {
        RunError::Locked => Error::Locked,
        RunError::Limit(_) => Error::BadLimits,
        RunError::UnknownWallet | RunError::UnsupportedWallet | RunError::BadAddress => {
            Error::Unsupported
        }
        _ => Error::Storage,
    }
}

fn transfer_of(op: &PlannedOp) -> Result<PermittedTransfer, Error> {
    let Route::Deposit { call, row, .. } = &op.route else {
        return Err(Error::Unsupported);
    };
    let asset = TransferAsset {
        contract: call.contract.clone(),
        amount: call.amount.clone(),
        value_usd: op.usd.clone(),
    };
    PermittedTransfer::to_deposit(row, asset).ok_or(Error::NoAddress)
}

fn withdrawal_of(batch: &Batch, op: &PlannedOp) -> Result<PermittedWithdrawal, Error> {
    let Route::Withdraw {
        network, client_id, ..
    } = &op.route
    else {
        return Err(Error::Unsupported);
    };
    let payout = Payout {
        account: batch.account_id.clone(),
        exchange: batch.exchange,
        coin: batch.asset.clone(),
        network: network.clone(),
        amount: Decimal::parse(&text(&op.amount)).ok_or(Error::BadAmount)?,
        client_id: takes_client_id(batch.exchange).then(|| client_id.clone()),
    };
    let permitted = PermittedWithdrawal::to_wallet(&op.wallet, payout).ok_or(Error::Unsupported)?;
    with_top_up(
        batch.exchange,
        op,
        permitted.with_cost(op.usd.plus(&op.fee_usd)),
    )
}

/// One run that permits exactly the operations at `indices`.
fn permit(
    cx: &Runner<'_>,
    database: &Database,
    indices: &[usize],
    events: &mut Events,
) -> Result<String, Error> {
    let batch = cx.batches.batch();
    let batch = batch.as_ref().ok_or(Error::NoBatch)?;
    let limits = remaining(batch)?;
    let ops: Vec<&PlannedOp> = indices.iter().map(|&at| &batch.items[at].op).collect();
    let now = (cx.now)();
    if batch.preview.direction == TransferDirection::Withdraw {
        let permitted = ops
            .iter()
            .map(|op| withdrawal_of(batch, op))
            .collect::<Result<Vec<_>, _>>()?;
        return cx
            .runs
            .approve_withdrawals_limited(database, permitted, &limits, now)
            .map_err(from_run);
    }
    let transfers = ops
        .iter()
        .map(|op| transfer_of(op))
        .collect::<Result<Vec<_>, _>>()?;
    let (approved, more) = cx.vault.call(|v| {
        Ok(cx
            .runs
            .approve_transfers(v, database, transfers, &limits, now))
    });
    events.extend(more);
    approved.map_err(|_| Error::Storage)?.map_err(from_run)
}

fn from_send(error: SendError) -> BatchOpError {
    match error {
        SendError::Network | SendError::NoSidecar => BatchOpError::Unreachable,
        SendError::Locked => BatchOpError::Locked,
        SendError::Refused | SendError::NoPrice => BatchOpError::Refused,
    }
}

fn from_exchange(error: Error) -> BatchOpError {
    match error {
        Error::Rejected | Error::NoWithdrawRight => BatchOpError::Rejected,
        Error::Unreachable | Error::SidecarUnavailable => BatchOpError::Unreachable,
        Error::Locked => BatchOpError::Locked,
        _ => BatchOpError::Refused,
    }
}

/// Sends one operation inside `run`: the hash the network took, or the exchange's id of the request.
fn send_one(
    cx: &Runner<'_>,
    run: &str,
    op: &PlannedOp,
    place: (ExchangeId, &str, &str),
) -> Result<String, BatchOpError> {
    let (exchange, account, asset) = place;
    match &op.route {
        Route::Deposit { call, network, .. } => {
            let at = RunRef {
                run_id: run.to_owned(),
                wallet_id: op.wallet.id.clone(),
                network: network.clone(),
            };
            cx.node.send(call, &at).map_err(from_send)
        }
        Route::Withdraw {
            code, client_id, ..
        } => {
            top_up_first(cx, run, op, (exchange, account, asset)).map_err(from_exchange)?;
            let call = WithdrawCall {
                exchange,
                account: account.to_owned(),
                run: run.to_owned(),
                coin: asset.to_owned(),
                network: code,
                address: op.wallet.address.clone(),
                amount: text(&op.amount),
                client_id: client_id.clone(),
            };
            cx.node.withdraw(&call).map_err(from_exchange)
        }
    }
}

/// The step of an operation in its run's log.
fn op_step(op: &PlannedOp) -> Word {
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

/// The target of the operation of `wallet` ends as its sending did (RN01b); a stop of the run settles it instead.
fn end_target(cx: &Runner<'_>, database: &Database, (run, wallet): (&str, &str), sent: (&Word, Option<BatchOpError>)) {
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

/// Sets the status of the operation at `at` and tells the window.
fn update(cx: &Runner<'_>, at: usize, change: impl FnOnce(&mut super::queue::Item)) {
    let state = {
        let mut batch = cx.batches.batch();
        let Some(batch) = batch.as_mut() else { return };
        change(&mut batch.items[at]);
        batch.state()
    };
    (cx.progress)(&state);
}

/// Sends the operation at `at`; how the loop goes on.
fn step(cx: &Runner<'_>, database: &Database, run: &str, at: usize) -> Option<End> {
    let (op, place) = {
        let batch = cx.batches.batch();
        let batch = batch.as_ref()?;
        let place = (
            batch.exchange,
            batch.account_id.clone(),
            batch.asset.clone(),
        );
        (batch.items[at].op.clone(), place)
    };
    let now = (cx.now)();
    let step_word = op_step(&op);
    if let Some(item) = cx.runs.item_of_wallet(run, &op.wallet.id) {
        cx.runs
            .start_item(database, (run, &item), &step_word, now)
            .ok();
    }
    update(cx, at, |item| {
        item.status = BatchOpStatus::Signing;
        item.error = None;
        item.run = Some(run.to_owned());
        item.tried = Some(now);
    });
    let sent = send_one(cx, run, &op, (place.0, &place.1, &place.2));
    let end = match sent {
        Err(BatchOpError::Locked) => Some(End::Locked),
        Err(BatchOpError::Refused) if !cx.runs.is_active(run) => Some(End::Limit),
        _ => None,
    };
    if end.is_none() {
        let failure = sent.as_ref().err().copied();
        end_target(cx, database, (run, &op.wallet.id), (&step_word, failure));
    }
    update(cx, at, |item| match (sent, end) {
        (Ok(id), _) => {
            item.status = BatchOpStatus::Sent;
            item.sent = Some((id, now));
        }
        (Err(_), Some(End::Locked)) => {
            item.status = BatchOpStatus::Cancelled;
            item.error = Some(BatchOpError::Locked);
        }
        (Err(_), Some(_)) => {
            item.status = BatchOpStatus::Cancelled;
            item.error = Some(BatchOpError::Limit);
        }
        (Err(error), None) => {
            item.status = BatchOpStatus::Failed;
            item.error = Some(error);
        }
    });
    end
}

fn audit(database: &Database, action: &str, batch: &Batch) {
    let count = |status: BatchOpStatus| {
        batch
            .items
            .iter()
            .filter(|item| item.status == status)
            .count()
    };
    let details = format!(
        "exchange={}; direction={:?}; operations={}; sent={}; failed={}; cancelled={}",
        batch.exchange.as_str(),
        batch.preview.direction,
        batch.items.len(),
        count(BatchOpStatus::Sent) + count(BatchOpStatus::Confirmed),
        count(BatchOpStatus::Failed),
        count(BatchOpStatus::Cancelled),
    );
    // The batch went or not regardless of the log; a failed log line does not change the answer.
    ActivityLog::new(database.clone())
        .append("batch", action, &details)
        .ok();
}

/// Marks what the loop did not reach, ends the run as the loop ended, and settles the phase.
fn close(
    cx: &Runner<'_>,
    database: &Database,
    run: &str,
    (indices, end): (&[usize], End),
) -> Option<BatchState> {
    // What went is asked after however the queue ended.
    super::confirm::confirm(cx, database);
    let mut batch = cx.batches.batch();
    let batch = batch.as_mut()?;
    for &at in indices {
        let item = &mut batch.items[at];
        if item.status == BatchOpStatus::Queued {
            item.status = BatchOpStatus::Cancelled;
            item.error = match end {
                End::Limit => Some(BatchOpError::Limit),
                End::Locked => Some(BatchOpError::Locked),
                _ => None,
            };
        }
    }
    let failed = batch
        .items
        .iter()
        .any(|item| item.status == BatchOpStatus::Failed);
    batch.phase = match end {
        End::Cancelled | End::Locked => BatchPhase::Cancelled,
        End::Limit => BatchPhase::Stopped,
        End::Through if failed => BatchPhase::Partial,
        End::Through => BatchPhase::Done,
    };
    let now = (cx.now)();
    match end {
        End::Through => cx.runs.finish_batch(database, run, !failed, now),
        _ => {
            cx.runs.cancel(database, run, now);
        }
    }
    audit(database, "done", batch);
    Some(batch.state())
}

/// Permits the operations at `indices`, sends them and confirms what was sent.
pub(super) fn run(
    cx: &Runner<'_>,
    database: &Database,
    indices: &[usize],
    events: &mut Events,
) -> Result<BatchState, Error> {
    let run = permit(cx, database, indices, events)?;
    if let Some(batch) = cx.batches.batch().as_mut() {
        let previous = indices.iter().find_map(|&at| batch.items[at].run.clone());
        if let Some(previous) = previous {
            cx.runs.link_retry(database, &run, &previous);
        }
        batch.phase = BatchPhase::Running;
        for &at in indices {
            batch.items[at].status = BatchOpStatus::Queued;
        }
        audit(database, "permit", batch);
    }
    let mut end = End::Through;
    for &at in indices {
        if cx.batches.cancelled() {
            end = End::Cancelled;
            break;
        }
        if let Some(stop) = step(cx, database, &run, at) {
            end = stop;
            break;
        }
    }
    let state = close(cx, database, &run, (indices, end)).ok_or(Error::NoBatch)?;
    (cx.progress)(&state);
    Ok(state)
}
