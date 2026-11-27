//! How a run goes on and ends (RN01b, ADR 0078, ADR 0020: pause and stop apart). A paused run keeps its keys and
//! its deadline but signs nothing and starts no target; the person resumes it. A stop by the person, the end of
//! a run whose targets are through, and a crash of its plugin each settle the targets that did not end, retire
//! the run (its keys go) and write the closing line.

use super::RunBook;
use super::RunError;
use super::book::guard;
use super::events::{Key, Level, Line, Var, Word};
use super::items::Settle;
use super::journal::Change;
use crate::db::{Database, RunEnd, RunStatus, iso_utc};

impl RunBook {
    /// Pauses a run of held keys that goes on.
    pub fn pause(&self, database: &Database, id: &str, now_ms: u64) -> Result<(), RunError> {
        self.active(id)?;
        if !guard(&self.paused).insert(id.to_owned()) {
            return Err(RunError::Paused);
        }
        self.set_going(database, id, (RunStatus::Paused, Key::Pause), now_ms);
        Ok(())
    }

    /// Resumes a paused run, unless its time ran out meanwhile (then it stops at the deadline).
    pub fn resume(&self, database: &Database, id: &str, now_ms: u64) -> Result<(), RunError> {
        if !guard(&self.paused).contains(id) {
            return Err(RunError::ItemState);
        }
        if self.expire_due(database, now_ms) > 0 {
            self.active(id)?;
        }
        guard(&self.paused).remove(id);
        self.set_going(database, id, (RunStatus::Running, Key::Resume), now_ms);
        Ok(())
    }

    pub fn is_paused(&self, id: &str) -> bool {
        guard(&self.paused).contains(id)
    }

    /// Whether the run ended in this process (at a limit, stopped, done or failed).
    pub fn has_ended(&self, id: &str) -> bool {
        guard(&self.stopped).contains_key(id)
    }

    /// Stops a run that goes on because the person stopped it (`rn.status.stopped`): its keys go and it signs
    /// nothing more. Returns whether such a run was here.
    pub fn cancel(&self, database: &Database, id: &str, now_ms: u64) -> bool {
        if !self.is_active(id) || !self.retire(id) {
            return false;
        }
        let line = Line::new(Level::Info, &Word::of("run"), Key::UserStop);
        self.settle_items(database, id, (Settle::Waiting, "stopped"));
        self.end(database, id, (RunStatus::Stopped, line), now_ms);
        true
    }

    /// Ends a run whose targets are through: `done`, or `done_errors` when some failed. Targets still waiting do
    /// not start. Returns whether the run was here.
    pub fn complete(&self, database: &Database, id: &str, now_ms: u64) -> bool {
        if !self.retire(id) {
            return false;
        }
        self.settle_items(database, id, (Settle::All, "stopped"));
        let failed = self.failed_items(id);
        self.end(database, id, ending(failed, None), now_ms);
        true
    }

    /// Ends a batch's run when its queue is through (B01): `done` when every operation went, `done_errors`
    /// otherwise. An unknown run writes nothing.
    pub fn finish_batch(&self, database: &Database, id: &str, ok: bool, now_ms: u64) {
        if !self.retire(id) {
            return;
        }
        self.settle_items(database, id, (Settle::All, "stopped"));
        let failed = if ok { 0 } else { self.failed_items(id).max(1) };
        self.end(database, id, ending(failed, Some("batch")), now_ms);
    }

    /// Ends a run whose plugin exited (`rn.ev.crash`, PL02): `failed`. Returns whether the run was here.
    pub fn crash(&self, database: &Database, id: &str, plugin: &Word, now_ms: u64) -> bool {
        if !self.retire(id) {
            return false;
        }
        let line =
            Line::new(Level::Error, &Word::of("run"), Key::Crash).with("plugin", Var::word(plugin));
        self.settle_items(database, id, (Settle::All, "crash"));
        self.end(database, id, (RunStatus::Failed, line), now_ms);
        true
    }

    /// Writes the end of a retired run: its status and closing line (the caller settled its targets).
    pub(super) fn end(
        &self,
        database: &Database,
        id: &str,
        (status, line): (RunStatus, Line),
        now_ms: u64,
    ) {
        let end = RunEnd {
            status,
            at: iso_utc(now_ms),
            event: line.row(now_ms),
        };
        self.record(
            database,
            Change::Finish {
                run: id.to_owned(),
                end,
            },
        );
    }

    fn set_going(
        &self,
        database: &Database,
        id: &str,
        (status, key): (RunStatus, Key),
        now_ms: u64,
    ) {
        let change = Change::Status {
            run: id.to_owned(),
            status,
        };
        self.record(database, change);
        self.log(
            database,
            id,
            &Line::new(Level::Info, &Word::of("run"), key),
            now_ms,
        );
    }
}

/// The status and closing line of a run whose targets are through, `failed` of them failed.
fn ending(failed: usize, step: Option<&'static str>) -> (RunStatus, Line) {
    let step = Word::of(step.unwrap_or("run"));
    if failed == 0 {
        return (RunStatus::Done, Line::new(Level::Info, &step, Key::Done));
    }
    let line = Line::new(Level::Warn, &step, Key::DoneErrors).with("n", Var::count(failed as u64));
    (RunStatus::DoneErrors, line)
}
