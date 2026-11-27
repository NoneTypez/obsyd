//! The items of a run (RN01b, ADR 0078): one per target (a wallet or a profile), with the statuses of the
//! reference. Whoever carries the run out (the batch and the single transfer today, the plugin runner with PL02)
//! starts a target, retries a step, finishes a step and ends the target; the core checks every move, counts the
//! attempts and the signatures, and writes a line for each. Items stay in memory after their run ends, so a
//! receipt that comes later still finds its target.

use super::RunBook;
use super::RunError;
use super::book::guard;
use super::events::{Key, Level, Line, Var, Word};
use super::journal::Change;
use crate::db::{Database, ItemStatus, RunItem, Runs};

/// The words an item's error may be: the reference's (`rn.err.*`) and the core's own. Any other is `other`.
const ITEM_ERRORS: [&str; 23] = [
    "rpc",
    "gas",
    "captcha",
    "nonce",
    "eligible",
    "proxy",
    "timeout",
    "network",
    "refused",
    "rejected",
    "unreachable",
    "disabled",
    "low_gas",
    "low_balance",
    "reverted",
    "dropped",
    "limit",
    "locked",
    "stopped",
    "interrupted",
    "crash",
    "price",
    "other",
];

/// Which targets a run's end settles.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Settle {
    /// The waiting ones: a target in flight finishes its step.
    Waiting,
    /// Every target that did not end.
    All,
}

/// The error word of an item: one of the list, or `other`.
pub fn item_error(reason: &Word) -> Word {
    ITEM_ERRORS
        .into_iter()
        .find(|word| *word == reason.as_str())
        .map_or_else(|| Word::of("other"), Word::of)
}

impl RunBook {
    /// Reads the items the database wrote for a new run.
    pub(super) fn load_items(&self, database: &Database, run: &str) -> Result<(), RunError> {
        let items = Runs::new(database.clone()).items(run)?;
        guard(&self.items).insert(run.to_owned(), items);
        Ok(())
    }

    /// The items of a run of this process, in their order.
    pub fn items_of(&self, run: &str) -> Vec<RunItem> {
        guard(&self.items).get(run).cloned().unwrap_or_default()
    }

    /// The item of `wallet` in `run`.
    pub fn item_of_wallet(&self, run: &str, wallet: &str) -> Option<String> {
        let items = guard(&self.items);
        let found = items
            .get(run)?
            .iter()
            .find(|item| item.wallet_id.as_deref() == Some(wallet));
        found.map(|item| item.id.clone())
    }

    /// A target starts a step (its first or the next one): one more attempt.
    pub fn start_item(
        &self,
        database: &Database,
        (run, item): (&str, &str),
        step: &Word,
        now_ms: u64,
    ) -> Result<(), RunError> {
        self.going(run)?;
        self.change_item(
            database,
            (run, item),
            |it| match it.status {
                ItemStatus::Queued | ItemStatus::Running => {
                    it.status = ItemStatus::Running;
                    it.attempts += 1;
                    Ok(Some(Line::new(Level::Info, step, Key::ItemStart)))
                }
                _ => Err(RunError::ItemState),
            },
            now_ms,
        )
    }

    /// A step of a running target failed and is tried again: one more attempt.
    pub fn retry_item(
        &self,
        database: &Database,
        (run, item): (&str, &str),
        (step, reason): (&Word, &Word),
        now_ms: u64,
    ) -> Result<(), RunError> {
        self.going(run)?;
        self.change_item(
            database,
            (run, item),
            |it| {
                if it.status != ItemStatus::Running {
                    return Err(RunError::ItemState);
                }
                it.attempts += 1;
                Ok(Some(
                    Line::new(Level::Warn, step, Key::Retry)
                        .with("n", Var::count(it.attempts.into()))
                        .with("err", Var::word(&item_error(reason))),
                ))
            },
            now_ms,
        )
    }

    /// A step of a running target is done.
    pub fn step_done(
        &self,
        database: &Database,
        (run, item): (&str, &str),
        step: &Word,
        now_ms: u64,
    ) -> Result<(), RunError> {
        self.change_item(
            database,
            (run, item),
            |it| {
                if it.status != ItemStatus::Running {
                    return Err(RunError::ItemState);
                }
                it.steps_done += 1;
                Ok(Some(Line::new(Level::Info, step, Key::ItemDone)))
            },
            now_ms,
        )
    }

    /// A running target ends: done (a target that finished no step yet finishes this one), or failed with a
    /// reason word.
    pub fn finish_item(
        &self,
        database: &Database,
        (run, item): (&str, &str),
        (step, failure): (&Word, Option<&Word>),
        now_ms: u64,
    ) -> Result<(), RunError> {
        self.change_item(
            database,
            (run, item),
            |it| {
                if it.status != ItemStatus::Running {
                    return Err(RunError::ItemState);
                }
                let Some(reason) = failure else {
                    it.status = ItemStatus::Done;
                    if it.steps_done > 0 {
                        return Ok(None);
                    }
                    it.steps_done = 1;
                    return Ok(Some(Line::new(Level::Info, step, Key::ItemDone)));
                };
                let word = item_error(reason);
                it.status = ItemStatus::Failed;
                it.error = Some(word.as_str().to_owned());
                Ok(Some(
                    Line::new(Level::Error, step, Key::FailedItem).with("err", Var::word(&word)),
                ))
            },
            now_ms,
        )
    }

    /// Counts a signature given to the target of `wallet`; returns its item.
    pub(super) fn count_action(
        &self,
        database: &Database,
        run: &str,
        wallet: &str,
    ) -> Option<String> {
        let item = {
            let mut items = guard(&self.items);
            let item = items
                .get_mut(run)?
                .iter_mut()
                .find(|it| it.wallet_id.as_deref() == Some(wallet))?;
            item.actions += 1;
            item.clone()
        };
        let id = item.id.clone();
        self.record(database, Change::Item(item));
        Some(id)
    }

    /// The run ended before its targets did. A waiting target did not start. With `Settle::All` (the run is
    /// through, or its plugin is gone) a target in flight ends too: not started, unless it was given a signature —
    /// then it may have gone, so it is failed with `reason` and «resume» never repeats it. With `Settle::Waiting` (a
    /// limit, or the person stopped it) a target in flight finishes its step and its executor ends it.
    pub(super) fn settle_items(
        &self,
        database: &Database,
        run: &str,
        (settle, reason): (Settle, &'static str),
    ) {
        let changed: Vec<RunItem> = {
            let mut items = guard(&self.items);
            let Some(items) = items.get_mut(run) else {
                return;
            };
            items
                .iter_mut()
                .filter(|it| match settle {
                    Settle::Waiting => it.status == ItemStatus::Queued,
                    Settle::All => matches!(it.status, ItemStatus::Queued | ItemStatus::Running),
                })
                .map(|it| {
                    if it.status == ItemStatus::Running && it.actions > 0 {
                        it.status = ItemStatus::Failed;
                        it.error = Some(reason.to_owned());
                    } else {
                        it.status = ItemStatus::Stopped;
                    }
                    it.clone()
                })
                .collect()
        };
        for item in changed {
            self.record(database, Change::Item(item));
        }
    }

    /// How many targets of a run failed.
    pub(super) fn failed_items(&self, run: &str) -> usize {
        guard(&self.items).get(run).map_or(0, |items| {
            items
                .iter()
                .filter(|it| it.status == ItemStatus::Failed)
                .count()
        })
    }

    /// The run goes on and is not paused.
    fn going(&self, run: &str) -> Result<(), RunError> {
        if !self.is_active(run) {
            return Err(RunError::Finished);
        }
        if self.is_paused(run) {
            return Err(RunError::Paused);
        }
        Ok(())
    }

    pub(super) fn change_item(
        &self,
        database: &Database,
        (run, item): (&str, &str),
        change: impl FnOnce(&mut RunItem) -> Result<Option<Line>, RunError>,
        now_ms: u64,
    ) -> Result<(), RunError> {
        let (state, line) = {
            let mut items = guard(&self.items);
            let found = items
                .get_mut(run)
                .and_then(|items| items.iter_mut().find(|it| it.id == item))
                .ok_or(RunError::UnknownItem)?;
            let line = change(found)?;
            (found.clone(), line)
        };
        self.record(database, Change::Item(state));
        if let Some(line) = line {
            self.log(database, run, &line.about(item), now_ms);
        }
        Ok(())
    }
}
