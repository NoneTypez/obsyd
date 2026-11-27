//! What became of the sent operations of a batch (B01, ADR 0067; Q80 item 3). After the queue, the core asks a few
//! times: the network for the receipt of a transfer, the exchange's history for a withdrawal. Before «Resume» or
//! «Retry failed» sends an operation again whose sending failed without an answer, it makes sure it did not go:
//! a transfer the core had signed is looked up by its hash (if the network has it or may still take it, it is not
//! sent again); a withdrawal is looked up in the history by the core's id of the request, or by the address and the
//! amount since it was tried (found: not sent again; not found: sent again with the same id of the request).

use super::super::ExchangeTransferError as Error;
use super::node::{Lookup, Outcome};
use super::prepare::Route;
use super::queue::{Item, Runner};
use super::{BatchOpError, BatchOpStatus};
use crate::commands::spot::math::text;
use crate::db::Database;
use crate::runs::GasPaid;

/// What the network or the exchange says of a sent operation now, and the gas a mined transfer paid; none when it
/// does not answer.
fn outcome(cx: &Runner<'_>, item: &Item, sent: &str) -> Option<(Outcome, Option<GasPaid>)> {
    let lookup = match &item.op.route {
        Route::Deposit { call, .. } => return cx.node.receipt(&call.rpc_url, sent).ok(),
        Route::Withdraw { client_id, .. } => {
            let batch = cx.batches.batch();
            let batch = batch.as_ref()?;
            Lookup {
                exchange: batch.exchange,
                account: batch.account_id.clone(),
                coin: batch.asset.clone(),
                id: Some(sent.to_owned()),
                client_id: client_id.clone(),
                address: item.op.wallet.address.clone(),
                amount: text(&item.op.amount),
                since_ms: item.tried.unwrap_or(0),
            }
        }
    };
    cx.node
        .lookup(&lookup)
        .ok()
        .flatten()
        .map(|(_, found)| (found, None))
}

fn apply(item: &mut Item, found: Outcome) {
    match found {
        Outcome::Pending => item.status = BatchOpStatus::Sent,
        Outcome::Confirmed => item.status = BatchOpStatus::Confirmed,
        Outcome::Failed => {
            item.status = BatchOpStatus::Failed;
            item.error = Some(match item.op.route {
                Route::Deposit { .. } => BatchOpError::Reverted,
                Route::Withdraw { .. } => BatchOpError::Rejected,
            });
        }
    }
}

fn sent_items(cx: &Runner<'_>) -> Vec<(usize, Item)> {
    let batch = cx.batches.batch();
    batch.as_ref().map_or_else(Vec::new, |batch| {
        batch
            .items
            .iter()
            .enumerate()
            .filter(|(_, item)| item.status == BatchOpStatus::Sent)
            .map(|(at, item)| (at, item.clone()))
            .collect()
    })
}

/// Writes into the item's run what a receipt or the history said (RN01b): it went, or not; still pending says
/// nothing yet.
fn settled(
    cx: &Runner<'_>,
    database: &Database,
    item: &Item,
    (found, paid): (Outcome, Option<&GasPaid>),
) {
    let Some(run) = item.run.as_deref() else {
        return;
    };
    let step = super::targets::op_step(&item.op);
    let went = match found {
        Outcome::Pending => return,
        Outcome::Confirmed => true,
        Outcome::Failed => false,
    };
    cx.runs.op_settled(
        database,
        (run, &item.op.wallet.id),
        (&step, went),
        paid,
        (cx.now)(),
    );
}

/// Asks after every sent operation, up to `confirm_rounds` times with `pause` between the rounds.
pub(super) fn confirm(cx: &Runner<'_>, database: &Database) {
    for round in 0..cx.confirm_rounds {
        let sent = sent_items(cx);
        if sent.is_empty() {
            return;
        }
        if round > 0 {
            std::thread::sleep(cx.pause);
        }
        for (at, item) in sent {
            let Some((id, _)) = &item.sent else { continue };
            let Some((found, paid)) = outcome(cx, &item, id) else {
                continue;
            };
            settled(cx, database, &item, (found, paid.as_ref()));
            let state = {
                let mut batch = cx.batches.batch();
                let Some(batch) = batch.as_mut() else { return };
                apply(&mut batch.items[at], found);
                batch.state()
            };
            (cx.progress)(&state);
        }
    }
}

/// The operations whose sending failed without an answer: they may have gone.
fn unsure(cx: &Runner<'_>) -> Vec<(usize, Item)> {
    let batch = cx.batches.batch();
    batch.as_ref().map_or_else(Vec::new, |batch| {
        batch
            .items
            .iter()
            .enumerate()
            .filter(|(_, item)| {
                item.status == BatchOpStatus::Failed
                    && item.error == Some(BatchOpError::Unreachable)
                    && item.sent.is_none()
            })
            .map(|(at, item)| (at, item.clone()))
            .collect()
    })
}

/// What the network or the exchange knows of an operation that may have gone: its id and outcome, none when it did
/// not go. An unanswered question is an error: nothing is sent again that the core cannot tell went or not.
fn find(cx: &Runner<'_>, item: &Item) -> Result<Option<(String, Outcome, Option<GasPaid>)>, Error> {
    let place = {
        let batch = cx.batches.batch();
        let batch = batch.as_ref().ok_or(Error::NoBatch)?;
        (
            batch.exchange,
            batch.account_id.clone(),
            batch.asset.clone(),
        )
    };
    match &item.op.route {
        Route::Deposit { call, .. } => {
            let run = item.run.as_deref().unwrap_or_default();
            let Some(hash) = cx.runs.signed_hash(run, &item.op.wallet.id) else {
                return Ok(None);
            };
            let (found, paid) = cx.node.receipt(&call.rpc_url, &hash)?;
            // A signed transfer the network does not hold yet may still be taken: it is not sent again.
            Ok((found != Outcome::Failed).then_some((hash, found, paid)))
        }
        Route::Withdraw { client_id, .. } => {
            let lookup = Lookup {
                exchange: place.0,
                account: place.1,
                coin: place.2,
                id: None,
                client_id: client_id.clone(),
                address: item.op.wallet.address.clone(),
                amount: text(&item.op.amount),
                since_ms: item.tried.unwrap_or(0),
            };
            Ok(cx
                .node
                .lookup(&lookup)?
                .filter(|(_, found)| *found != Outcome::Failed)
                .map(|(id, found)| (id, found, None)))
        }
    }
}

/// Before a resume: every operation that may have gone is looked up, and the ones that went are not sent again.
pub(super) fn settle_unsure(cx: &Runner<'_>, database: &Database) -> Result<(), Error> {
    for (at, item) in unsure(cx) {
        let Some((id, found, paid)) = find(cx, &item)? else {
            continue;
        };
        settled(cx, database, &item, (found, paid.as_ref()));
        let mut batch = cx.batches.batch();
        let Some(batch) = batch.as_mut() else {
            return Err(Error::NoBatch);
        };
        let item = &mut batch.items[at];
        item.sent = Some((id, item.tried.unwrap_or(0)));
        item.error = None;
        apply(item, found);
    }
    Ok(())
}
