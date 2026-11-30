//! The items and the log of a run (RN01b, ADR 0078): an item per target (a wallet or a profile) with its status,
//! attempts, finished steps, signatures and error word; the events, each naming its item when it is about one;
//! the targets that a run still holds. What an item may become is decided by the runs module, not here.

use rusqlite::{OptionalExtension, params};

use super::error::DbError;
use super::runs::{RunStatus, Runs, insert_row};

/// The status of one target (`rn.item.*`): `Stopped` reads «Not started».
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ItemStatus {
    Queued,
    Running,
    Done,
    Failed,
    Stopped,
}

impl ItemStatus {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Queued => "queued",
            Self::Running => "running",
            Self::Done => "done",
            Self::Failed => "failed",
            Self::Stopped => "stopped",
        }
    }

    pub(super) fn parse(text: &str) -> Result<Self, DbError> {
        [
            Self::Queued,
            Self::Running,
            Self::Done,
            Self::Failed,
            Self::Stopped,
        ]
        .into_iter()
        .find(|status| status.as_str() == text)
        .ok_or(DbError::Corrupt)
    }
}

/// One target of a run as stored.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RunItem {
    pub id: String,
    pub profile_id: Option<String>,
    pub wallet_id: Option<String>,
    pub status: ItemStatus,
    pub attempts: u32,
    pub steps_done: u32,
    /// The signatures the target was given (actions).
    pub actions: u32,
    /// One word of the error (`rn.err.*` and the core's own), never a free text.
    pub error: Option<String>,
}

/// One line to write into a run's log.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EventRow {
    pub item: Option<String>,
    pub ts: String,
    pub level: &'static str,
    pub step: String,
    pub message: String,
    /// The attempt the target was on when the line was written (L02); `None` for a line about the whole run.
    pub attempt: Option<u32>,
}

impl Runs {
    /// The items of a run in the order they were written.
    pub fn items(&self, run: &str) -> Result<Vec<RunItem>, DbError> {
        let rows = self.0.with(|conn| {
            let mut query = conn.prepare(
                "SELECT id, profile_id, wallet_id, status, attempts, steps_done, actions, error FROM run_items \
                 WHERE run_id = ?1 ORDER BY rowid",
            )?;
            let rows = query.query_map([run], |row| {
                Ok((
                    row.get::<_, String>(3)?,
                    RunItem {
                        id: row.get(0)?,
                        profile_id: row.get(1)?,
                        wallet_id: row.get(2)?,
                        status: ItemStatus::Queued,
                        attempts: row.get(4)?,
                        steps_done: row.get(5)?,
                        actions: row.get(6)?,
                        error: row.get(7)?,
                    },
                ))
            })?;
            Ok(rows.collect::<Result<Vec<_>, _>>()?)
        })?;
        rows.into_iter()
            .map(|(status, item)| {
                Ok(RunItem {
                    status: ItemStatus::parse(&status)?,
                    ..item
                })
            })
            .collect()
    }

    /// Writes the whole state of an item (so a write that waited for the database is the same as any other).
    pub fn write_item(&self, item: &RunItem) -> Result<(), DbError> {
        self.0.with(|conn| {
            conn.execute(
                "UPDATE run_items SET status = ?2, attempts = ?3, steps_done = ?4, actions = ?5, error = ?6 \
                 WHERE id = ?1",
                params![
                    item.id,
                    item.status.as_str(),
                    item.attempts,
                    item.steps_done,
                    item.actions,
                    item.error
                ],
            )?;
            Ok(())
        })
    }

    /// The status of a run that goes on: running or paused.
    pub fn set_status(&self, id: &str, status: RunStatus) -> Result<(), DbError> {
        self.0.with(|conn| {
            conn.execute(
                "UPDATE runs SET status = ?2 WHERE id = ?1",
                params![id, status.as_str()],
            )?;
            Ok(())
        })
    }

    /// `run` retries or goes on with `previous` (RN01b).
    pub fn set_retry_of(&self, run: &str, previous: &str) -> Result<(), DbError> {
        self.0.with(|conn| {
            conn.execute(
                "UPDATE runs SET retry_of = ?2 WHERE id = ?1",
                params![run, previous],
            )?;
            Ok(())
        })
    }

    pub fn event(&self, run: &str, row: &EventRow) -> Result<(), DbError> {
        self.0.with(|conn| {
            insert_row(conn, run, row)?;
            Ok(())
        })
    }

    pub fn events(&self, id: &str) -> Result<Vec<super::RunEvent>, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare(
                "SELECT ts, level, step, message, item_id, attempt FROM run_events WHERE run_id = ?1 ORDER BY ts, rowid",
            )?;
            let rows = query.query_map([id], |row| {
                Ok(super::RunEvent {
                    ts: row.get(0)?,
                    level: row.get(1)?,
                    step: row.get(2)?,
                    message: row.get(3)?,
                    item: row.get(4)?,
                    attempt: row.get(5)?,
                })
            })?;
            Ok(rows.collect::<Result<_, _>>()?)
        })
    }

    /// The wallets among `wallet_ids` that a run going on (running or paused) holds, in the order asked.
    pub fn busy_wallets(&self, wallet_ids: &[String]) -> Result<Vec<String>, DbError> {
        self.busy("wallet_id", wallet_ids)
    }

    /// The profiles among `profile_ids` that a run going on has an item of, in the order asked (P02).
    pub fn busy_profiles(&self, profile_ids: &[String]) -> Result<Vec<String>, DbError> {
        self.busy("profile_id", profile_ids)
    }

    fn busy(&self, column: &str, ids: &[String]) -> Result<Vec<String>, DbError> {
        let sql = format!(
            "SELECT 1 FROM run_items JOIN runs ON runs.id = run_items.run_id \
             WHERE run_items.{column} = ?1 AND runs.status IN ('running', 'paused') LIMIT 1"
        );
        let mut busy = Vec::new();
        for id in ids {
            let used = self
                .0
                .with(|conn| Ok(conn.query_row(&sql, [id], |_| Ok(())).optional()?))?;
            if used.is_some() {
                busy.push(id.clone());
            }
        }
        Ok(busy)
    }
}
