//! The end of a run of one action (W07, ADR 0052): a single transfer is a run whose only action stops it at once
//! (the keys go with the signature); the core then writes how it ended — `done` with the hash the network took, or
//! `failed` with one reason word — and the run signs nothing more.

use super::RunBook;
use super::book::Change;
use crate::db::{Database, RunEnd, RunStatus, iso_utc};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RunOutcome {
    /// The network took the transaction.
    Sent { hash: String },
    /// It was not sent; the word names why (no address, amount or data).
    Failed { reason: &'static str },
}

impl RunBook {
    /// Ends the run `id` of this process with `outcome`. An unknown run writes nothing.
    pub fn finish(&self, database: &Database, id: &str, outcome: RunOutcome, now_ms: u64) {
        if !self.retire(id) {
            return;
        }
        let (status, level, message) = match outcome {
            RunOutcome::Sent { hash } => (RunStatus::Done, "info", format!("sent; hash={hash}")),
            RunOutcome::Failed { reason } => (
                RunStatus::Failed,
                "error",
                format!("failed; reason={reason}"),
            ),
        };
        let end = RunEnd {
            status,
            at: iso_utc(now_ms),
            step: "transfer",
            level,
            message,
        };
        self.record(
            database,
            Change::Finish {
                run: id.to_owned(),
                end,
            },
        );
    }
}
