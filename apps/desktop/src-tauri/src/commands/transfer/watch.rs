//! What became of a single transfer after its signature (W07b, ADR 0079). The core asks `evm.receipt` by the hash it
//! computed itself. An answered transfer is `done` at once and its receipt settles the fee paid (and a revert fails
//! the run). A transfer whose sending went silent is not written failed: it is `done` once the network has it,
//! `failed; reason=dropped` once the sender's mined nonce passed it without its receipt (another transaction took
//! its place, so it never goes), and `running` while neither is known.

use std::time::Duration;

use super::node::{SendError, TransferNode};
use super::receipt::Receipt;
use crate::db::Database;
use crate::runs::{RunBook, RunOutcome, Word};

/// After an answered send: as the batch asks (B01).
pub const CONFIRM_PACE: (u32, Duration) = (12, Duration::from_secs(5));
/// After a silent send: up to the hour a single transfer's run lasts.
pub const UNSURE_PACE: (u32, Duration) = (120, Duration::from_secs(30));

/// A signed transfer to follow: its run, wallet, node, sender and the hash the core computed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Watch {
    pub run_id: String,
    pub wallet_id: String,
    pub rpc_url: String,
    pub from: String,
    pub hash: String,
    /// The sending went silent: the run waits for the receipt (`running`).
    pub unsure: bool,
}

impl Watch {
    pub fn pace(&self) -> (u32, Duration) {
        if self.unsure {
            UNSURE_PACE
        } else {
            CONFIRM_PACE
        }
    }
}

/// How a look at the network ended.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Looked {
    /// A receipt: the transaction went (or reverted) and the fee it paid is counted.
    Mined,
    /// Another transaction of the sender took its nonce: it never goes.
    Dropped,
    /// Not known yet (no receipt, or the node did not answer).
    Unknown,
}

fn receipt(node: &dyn TransferNode, watch: &Watch) -> Result<Receipt, SendError> {
    node.receipt(&watch.rpc_url, &watch.hash, &watch.from)
}

/// One look: writes what a receipt or a passed nonce tells and says which it was.
pub fn look(
    book: &RunBook,
    database: &Database,
    node: &dyn TransferNode,
    watch: &Watch,
    now: &dyn Fn() -> u64,
) -> Looked {
    let nonce = book.signed_nonce(&watch.run_id, &watch.wallet_id);
    let found = match receipt(node, watch) {
        // Mined between the receipt and the nonce the sidecar read: ask the receipt once more.
        Ok(Receipt::Pending { nonce: Some(mined) }) if nonce.is_some_and(|ours| mined > ours) => {
            match receipt(node, watch) {
                Ok(Receipt::Pending { .. }) => {
                    if watch.unsure {
                        let outcome = RunOutcome::Failed { reason: "dropped" };
                        book.finish(database, &watch.run_id, outcome, now());
                    }
                    return Looked::Dropped;
                }
                other => other,
            }
        }
        other => other,
    };
    let Ok(Receipt::Mined { went, paid }) = found else {
        return Looked::Unknown;
    };
    if watch.unsure {
        let outcome = RunOutcome::Sent {
            hash: watch.hash.clone(),
        };
        book.finish(database, &watch.run_id, outcome, now());
    }
    let step = Word::of("transfer");
    let target = (watch.run_id.as_str(), watch.wallet_id.as_str());
    book.op_settled(database, target, (&step, went), Some(&paid), now());
    if !went {
        book.transfer_reverted(database, &watch.run_id);
    }
    Looked::Mined
}

/// Looks up to `rounds` times with `pause` between, until the network tells.
pub fn watch_with(
    book: &RunBook,
    database: &Database,
    node: &dyn TransferNode,
    watch: &Watch,
    (rounds, pause): (u32, Duration),
    now: &dyn Fn() -> u64,
) -> Looked {
    for round in 0..rounds {
        if round > 0 {
            std::thread::sleep(pause);
        }
        let looked = look(book, database, node, watch, now);
        if looked != Looked::Unknown {
            return looked;
        }
    }
    Looked::Unknown
}
