//! The run card (RN04, ADR 0089). The runs of projects that go on are read from the book's memory, so the rail
//! and the auto-lock screen see them while the database is closed (Q99 item 7). «Retry failed» of a run that goes
//! on puts its failed targets back into its queue under the same permit and limits: the runner takes the next
//! waiting target itself. A run that ended has its follow-ups under a new permit (`follow_up.rs`).

use super::RunBook;
use super::RunError;
use super::book::guard;
use super::events::{Key, Level, Line, Var, Word};
use super::journal::Change;
use crate::db::{Database, ItemStatus, RunItem};
use crate::limits::Usd;

/// A run of a project that goes on in this process: its names, whether it is paused, its tally against its
/// limits and how many of its targets are through (`targets` = done or failed, all).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GoingRun {
    pub id: String,
    pub project: String,
    pub plugin: Option<String>,
    pub paused: bool,
    pub spent: Usd,
    pub max_usd: Usd,
    pub actions: u32,
    pub max_actions: u32,
    pub deadline_ms: u64,
    pub targets: (u32, u32),
}

fn through(items: &[RunItem]) -> (u32, u32) {
    let count = |n: usize| u32::try_from(n).unwrap_or(u32::MAX);
    let done = items
        .iter()
        .filter(|it| matches!(it.status, ItemStatus::Done | ItemStatus::Failed))
        .count();
    (count(done), count(items.len()))
}

impl RunBook {
    /// The runs of projects that go on, in no set order.
    pub fn going_runs(&self) -> Vec<GoingRun> {
        let runs: Vec<_> = guard(&self.runs)
            .iter()
            .map(|(id, run)| (id.clone(), std::sync::Arc::clone(run)))
            .collect();
        runs.into_iter()
            .filter_map(|(id, run)| {
                let run = guard(&run);
                let label = run.label.clone()?;
                Some(GoingRun {
                    paused: self.is_paused(&id),
                    targets: through(&self.items_of(&id)),
                    id,
                    project: label.project,
                    plugin: label.plugin,
                    spent: run.tally.spent().clone(),
                    max_usd: run.limits.max_usd().clone(),
                    actions: run.tally.actions(),
                    max_actions: run.limits.max_actions(),
                    deadline_ms: run.limits.deadline_ms(),
                })
            })
            .collect()
    }

    /// Puts the failed targets of a run that goes on (running or paused) back into its queue, each with a line
    /// `retry; n=<its next attempt>; err=<its error>`. Returns how many.
    pub fn requeue_failed(
        &self,
        database: &Database,
        run: &str,
        now_ms: u64,
    ) -> Result<u32, RunError> {
        if !guard(&self.runs).contains_key(run) {
            return Err(self.active(run).err().unwrap_or(RunError::UnknownRun));
        }
        let again: Vec<(RunItem, Line)> = {
            let mut items = guard(&self.items);
            let Some(items) = items.get_mut(run) else {
                return Ok(0);
            };
            items
                .iter_mut()
                .filter(|it| it.status == ItemStatus::Failed)
                .map(|it| {
                    let error = it.error.take().unwrap_or_else(|| "other".to_owned());
                    it.status = ItemStatus::Queued;
                    let line = Line::new(Level::Warn, &Word::of("run"), Key::Retry)
                        .with("n", Var::count(u64::from(it.attempts) + 1))
                        .with(
                            "err",
                            Var::word(&Word::parse(&error).unwrap_or(Word::of("other"))),
                        )
                        .about(&it.id);
                    (it.clone(), line)
                })
                .collect()
        };
        for (item, line) in &again {
            self.record(database, Change::Item(item.clone()));
            self.log(database, run, line, now_ms);
        }
        Ok(u32::try_from(again.len()).unwrap_or(u32::MAX))
    }
}
