//! What became of an operation after its signature (RN01b, ADR 0078): the network or the exchange took it
//! (`sent`), and later a receipt or the exchange's history says it went (`confirmed`) or not (`reverted`). The line
//! names the target and, for a transaction, the hash the core computed when it signed — never the text a node or
//! an exchange answered. A target whose sending failed but that turns out to have gone is done after all.

use super::RunBook;
use super::book::guard;
use super::events::{Key, Level, Line, Var, Word};
use super::fees::{GasPaid, Settled};
use super::journal::Change;
use crate::db::{Database, ItemStatus};

impl RunBook {
    /// `run` goes on with what `previous` left (a batch's «Resume» or «Retry failed», B01).
    pub fn link_retry(&self, database: &Database, run: &str, previous: &str) {
        let change = Change::Link {
            run: run.to_owned(),
            previous: previous.to_owned(),
        };
        self.record(database, change);
    }

    /// The operation of `wallet` in `run` was taken by the network or the exchange.
    pub fn op_sent(
        &self,
        database: &Database,
        (run, wallet): (&str, &str),
        step: &Word,
        now_ms: u64,
    ) {
        let line = self.op_line(run, wallet, Line::new(Level::Info, step, Key::Sent));
        self.log(database, run, &line, now_ms);
    }

    /// A receipt or the exchange's history for the operation of `wallet` in `run`: it went, or it did not. A
    /// receipt with the gas paid counts that fee in place of the worst case (W07b) and names it in the line.
    pub fn op_settled(
        &self,
        database: &Database,
        (run, wallet): (&str, &str),
        (step, went): (&Word, bool),
        paid: Option<&GasPaid>,
        now_ms: u64,
    ) {
        let key = if went { Key::Confirmed } else { Key::Reverted };
        let level = if went { Level::Info } else { Level::Error };
        let mut line = self.op_line(run, wallet, Line::new(level, step, key));
        match paid.map(|paid| self.settle_fee(database, (run, wallet), paid)) {
            Some(Settled::Before) => return,
            Some(Settled::Paid(fee)) => line = line.with("fee", Var::usd(&fee)),
            Some(Settled::NotBelieved) | None => {}
        }
        if went {
            self.went_after_all(database, run, wallet);
        } else {
            self.reverted(database, run, wallet);
        }
        self.log(database, run, &line, now_ms);
    }

    fn op_line(&self, run: &str, wallet: &str, line: Line) -> Line {
        let mut line = line;
        if let Some(hash) = self.signed_tx(run, wallet) {
            line = line.with("hash", Var::hash(hash));
        }
        match self.item_of_wallet(run, wallet) {
            Some(item) => line.about(&item),
            None => line,
        }
    }

    /// A failed target whose operation went is done (its error goes).
    fn went_after_all(&self, database: &Database, run: &str, wallet: &str) {
        self.turn(
            database,
            (run, wallet),
            (ItemStatus::Failed, ItemStatus::Done, None),
        );
    }

    /// A done target whose transaction reverted failed after all (W07b).
    fn reverted(&self, database: &Database, run: &str, wallet: &str) {
        let error = Some("reverted".to_owned());
        self.turn(
            database,
            (run, wallet),
            (ItemStatus::Done, ItemStatus::Failed, error),
        );
    }

    /// Moves the target of `wallet` from `from` to `to` with `error`; another status stays.
    fn turn(
        &self,
        database: &Database,
        (run, wallet): (&str, &str),
        (from, to, error): (ItemStatus, ItemStatus, Option<String>),
    ) {
        let changed = {
            let mut items = guard(&self.items);
            let Some(item) = items.get_mut(run).and_then(|items| {
                items
                    .iter_mut()
                    .find(|it| it.wallet_id.as_deref() == Some(wallet))
            }) else {
                return;
            };
            if item.status != from {
                return;
            }
            item.status = to;
            item.error = error;
            item.clone()
        };
        self.record(database, Change::Item(changed));
    }
}
