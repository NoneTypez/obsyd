//! The end of a run of one action (W07, ADR 0052): a single transfer is a run whose only action stops it at once
//! (the keys go with the signature); the core then writes how it ended — `done` with the hash of the transaction
//! the core itself signed, or `failed` with one reason word — and the run signs nothing more. Its one target ends
//! the same way (RN01b).

use super::RunBook;
use super::book::guard;
use super::events::{Key, Level, Line, Var, Word};
use super::items::Settle;
use super::journal::Change;
use crate::db::{Database, RunStatus};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RunOutcome {
    /// The network took the transaction (the hash the sidecar reported; the log names the core's own).
    Sent { hash: String },
    /// It was not sent; the word names why (no address, amount or data).
    Failed { reason: &'static str },
}

impl RunBook {
    /// Ends the run `id` of this process with `outcome`. An unknown run writes nothing.
    pub fn finish(&self, database: &Database, id: &str, outcome: RunOutcome, now_ms: u64) {
        guard(&self.awaiting).remove(id);
        if !self.retire(id) {
            return;
        }
        let step = Word::of("transfer");
        let item = self.items_of(id).into_iter().next();
        let (status, line, failure) = match outcome {
            RunOutcome::Sent { .. } => {
                let mut line = Line::new(Level::Info, &step, Key::Sent);
                let hash = item
                    .as_ref()
                    .and_then(|it| it.wallet_id.as_deref())
                    .and_then(|wallet| self.signed_tx(id, wallet));
                if let Some(hash) = hash {
                    line = line.with("hash", Var::hash(hash));
                }
                (RunStatus::Done, line, None)
            }
            RunOutcome::Failed { reason } => {
                let word = Word::of(reason);
                let line =
                    Line::new(Level::Error, &step, Key::Failed).with("reason", Var::word(&word));
                (RunStatus::Failed, line, Some(word))
            }
        };
        let mut line = line;
        if let Some(item) = item {
            self.finish_item(database, (id, &item.id), (&step, failure.as_ref()), now_ms)
                .ok();
            line = line.about(&item.id);
        }
        self.settle_items(database, id, (Settle::All, "stopped"));
        self.end(database, id, (status, line), now_ms);
    }
}

impl RunBook {
    /// The sending of the run's one signed transaction went silent and the network may still take it (W07b): the
    /// run goes on as `running`, its target in flight, signing nothing, until `finish` says how it ended. An
    /// unlock does not call it interrupted meanwhile; a restart does (nothing watches it then).
    pub fn awaiting_receipt(&self, database: &Database, id: &str) {
        if !self.retire(id) {
            return;
        }
        guard(&self.awaiting).insert(id.to_owned());
        let change = Change::Status {
            run: id.to_owned(),
            status: RunStatus::Running,
        };
        self.record(database, change);
    }

    /// The single transfer of `id`, ended `done`, reverted on chain: the run failed after all (W07b).
    pub fn transfer_reverted(&self, database: &Database, id: &str) {
        let change = Change::Status {
            run: id.to_owned(),
            status: RunStatus::Failed,
        };
        self.record(database, change);
    }
}
