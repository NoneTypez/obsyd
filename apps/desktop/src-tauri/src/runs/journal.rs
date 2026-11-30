//! What the runs write into the database (RN01a, RN01b): the tally, the items, the lines of the log, a pause,
//! a stop and an end. The tally in memory is the one that counts; a change made while the database is closed
//! (the vault is locked, Q26) waits in order and is written when it opens.

use super::RunBook;
use super::book::guard;
use super::events::Line;
use crate::db::{Database, DbError, EventRow, RunEnd, RunItem, RunStatus, RunStop, Runs};

/// At most this many refusal lines wait while the database is closed; later ones are dropped (every other change
/// always waits: a sidecar can repeat refusals, it cannot repeat signatures).
const MAX_WAITING_REFUSALS: usize = 1_000;

/// A database change of a run.
pub(super) enum Change {
    Tally {
        run: String,
        spent: (String, u32),
        actions: u32,
    },
    Item(RunItem),
    Status {
        run: String,
        status: RunStatus,
    },
    /// The run goes on with what `previous` left.
    Link {
        run: String,
        previous: String,
    },
    Event {
        run: String,
        row: EventRow,
        /// A refusal: dropped when too many wait.
        refusal: bool,
    },
    Stop {
        run: String,
        stop: RunStop,
    },
    Finish {
        run: String,
        end: RunEnd,
    },
}

impl RunBook {
    /// Writes `line` into the log of `run`.
    pub(super) fn log(&self, database: &Database, run: &str, line: &Line, now_ms: u64) {
        let change = Change::Event {
            run: run.to_owned(),
            row: self.row_of(run, line, now_ms),
            refusal: false,
        };
        self.record(database, change);
    }

    pub(super) fn log_refusal(&self, database: &Database, run: &str, line: &Line, now_ms: u64) {
        let change = Change::Event {
            run: run.to_owned(),
            row: self.row_of(run, line, now_ms),
            refusal: true,
        };
        self.record(database, change);
    }

    /// The row of `line` with the attempt its target is on now (L02): written with the line, so it stays true when
    /// the target tries again. No attempt for a line about the whole run or a target that never started. The items
    /// are locked alone and let go at once (no caller logs while it holds them).
    fn row_of(&self, run: &str, line: &Line, now_ms: u64) -> EventRow {
        let mut row = line.row(now_ms);
        row.attempt = row.item.as_deref().and_then(|item| {
            let items = guard(&self.items);
            let found = items.get(run)?.iter().find(|it| it.id == item)?;
            Some(found.attempts).filter(|n| *n > 0)
        });
        row
    }

    pub(super) fn record(&self, database: &Database, change: Change) {
        let status = super::notify::status_of(&change);
        let line = super::notify::line_of(&change).map(str::to_owned);
        self.write_or_wait(database, change);
        if let Some((run, status)) = status {
            self.changed(&run, status);
            self.ended_run(&run, status);
        }
        if let Some(run) = line {
            self.logged(&run);
        }
    }

    fn write_or_wait(&self, database: &Database, change: Change) {
        let mut waiting = guard(&self.waiting);
        if waiting.is_empty() && write(database, &change).is_ok() {
            return;
        }
        match &change {
            Change::Tally { run, .. } => {
                waiting
                    .retain(|old| !matches!(old, Change::Tally { run: other, .. } if other == run));
            }
            Change::Item(item) => {
                waiting.retain(|old| !matches!(old, Change::Item(other) if other.id == item.id));
            }
            _ => {}
        }
        let refusals = waiting
            .iter()
            .filter(|c| matches!(c, Change::Event { refusal: true, .. }))
            .count();
        let refusal = matches!(change, Change::Event { refusal: true, .. });
        if !refusal || refusals < MAX_WAITING_REFUSALS {
            waiting.push(change);
        }
        flush_waiting(database, &mut waiting);
    }

    /// Writes the changes that waited for the database, in order; stops at the first that still fails.
    pub fn flush(&self, database: &Database) {
        flush_waiting(database, &mut guard(&self.waiting));
    }
}

fn flush_waiting(database: &Database, waiting: &mut Vec<Change>) {
    let written = waiting
        .iter()
        .take_while(|change| write(database, change).is_ok())
        .count();
    waiting.drain(..written);
}

fn write(database: &Database, change: &Change) -> Result<(), DbError> {
    let runs = Runs::new(database.clone());
    match change {
        Change::Tally {
            run,
            spent,
            actions,
        } => runs.record_tally(run, (&spent.0, spent.1), *actions),
        Change::Item(item) => runs.write_item(item),
        Change::Status { run, status } => runs.set_status(run, *status),
        Change::Link { run, previous } => runs.set_retry_of(run, previous),
        Change::Event { run, row, .. } => runs.event(run, row),
        Change::Stop { run, stop } => runs.stop(run, stop),
        Change::Finish { run, end } => runs.finish(run, end),
    }
}
