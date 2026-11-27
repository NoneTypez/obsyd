//! The targets of a plugin's run (PL02, ADR 0082): the plugin runner moves them through the same checked moves as
//! every executor (`items.rs`), plus two of its own. A step the plugin reports goes to the run log — done is
//! `itemDone`, failed and skipped are lines of their own — always for the target in flight. A target the person's
//! pause interrupted goes back to the queue, unless it was given a signature: that one may have gone, so it fails
//! `stopped` and only «Retry failed» repeats it (ADR 0078).

use super::events::{Key, Level, Line, Var, Word};
use super::{RunBook, RunError};
use crate::db::{Database, ItemStatus};

/// How a step of a plugin ended for its target (`StepResult` of the SDK).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StepResult {
    Ok,
    Failed,
    Skipped,
}

impl StepResult {
    pub fn parse(text: &str) -> Option<Self> {
        match text {
            "ok" => Some(Self::Ok),
            "failed" => Some(Self::Failed),
            "skipped" => Some(Self::Skipped),
            _ => None,
        }
    }
}

impl RunBook {
    /// A step the plugin reported for its running target.
    pub fn plugin_step(
        &self,
        database: &Database,
        (run, item): (&str, &str),
        (step, result): (&Word, StepResult),
        now_ms: u64,
    ) -> Result<(), RunError> {
        if result == StepResult::Ok {
            return self.step_done(database, (run, item), step, now_ms);
        }
        self.change_item(
            database,
            (run, item),
            |it| {
                if it.status != ItemStatus::Running {
                    return Err(RunError::ItemState);
                }
                let (level, key) = match result {
                    StepResult::Failed => (Level::Warn, Key::StepFailed),
                    _ => (Level::Info, Key::StepSkipped),
                };
                Ok(Some(Line::new(level, step, key)))
            },
            now_ms,
        )
    }

    /// The target in flight when the person paused the run: back to the queue, or failed if it was given a
    /// signature.
    pub fn requeue_item(
        &self,
        database: &Database,
        (run, item): (&str, &str),
        now_ms: u64,
    ) -> Result<(), RunError> {
        self.interrupt_item(database, (run, item), ItemStatus::Queued, now_ms)
    }

    /// The target in flight when its run stopped (the person, a limit, the deadline): not started, or failed if it
    /// was given a signature, so «resume» never repeats it.
    pub fn stop_item(
        &self,
        database: &Database,
        (run, item): (&str, &str),
        now_ms: u64,
    ) -> Result<(), RunError> {
        self.interrupt_item(database, (run, item), ItemStatus::Stopped, now_ms)
    }

    fn interrupt_item(
        &self,
        database: &Database,
        (run, item): (&str, &str),
        without_action: ItemStatus,
        now_ms: u64,
    ) -> Result<(), RunError> {
        self.change_item(
            database,
            (run, item),
            |it| {
                if it.status != ItemStatus::Running {
                    return Err(RunError::ItemState);
                }
                if it.actions > 0 {
                    it.status = ItemStatus::Failed;
                    it.error = Some("stopped".to_owned());
                    let word = Word::of("stopped");
                    return Ok(Some(
                        Line::new(Level::Error, &Word::of("run"), Key::FailedItem)
                            .with("err", Var::word(&word)),
                    ));
                }
                it.status = without_action;
                let key = if without_action == ItemStatus::Queued {
                    Key::Requeued
                } else {
                    Key::Interrupted
                };
                Ok(Some(Line::new(Level::Info, &Word::of("run"), key)))
            },
            now_ms,
        )
    }
}
