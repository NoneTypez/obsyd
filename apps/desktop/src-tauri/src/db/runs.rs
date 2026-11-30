//! `runs` of a permit (RN01a, ADR 0051): the run with its limits, its wallets (`run_items`) and its allow list in
//! one transaction; the exact tally; a stop with its reason and an event; runs a restart cut short.

use rusqlite::{OptionalExtension, params};

use super::error::DbError;
use super::handle::Database;
use super::ids::new_id;
use super::run_items::EventRow;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RunStatus {
    Running,
    /// Stopped by a limit (`rn.status.limit`).
    Limit,
    /// The application ended while the run went (its keys were in memory only).
    Interrupted,
    /// A run of one action that did it (`rn.status.done`, W07).
    Done,
    /// A run of one action that could not do it (`rn.status.failed`, W07).
    Failed,
    /// Stopped by the person: a cancelled batch (`rn.status.stopped`, B01).
    Stopped,
    /// Paused by the person: it holds its keys and signs nothing until it resumes (`rn.status.paused`, RN01b).
    Paused,
    /// Every target was through and some failed (`rn.status.doneErr`, RN01b).
    DoneErrors,
}

impl RunStatus {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Running => "running",
            Self::Limit => "limit",
            Self::Interrupted => "interrupted",
            Self::Done => "done",
            Self::Failed => "failed",
            Self::Stopped => "stopped",
            Self::Paused => "paused",
            Self::DoneErrors => "done_errors",
        }
    }

    pub(super) fn parse(text: &str) -> Result<Self, DbError> {
        [
            Self::Running,
            Self::Limit,
            Self::Interrupted,
            Self::Done,
            Self::Failed,
            Self::Stopped,
            Self::Paused,
            Self::DoneErrors,
        ]
        .into_iter()
        .find(|status| status.as_str() == text)
        .ok_or(DbError::Corrupt)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AllowKind {
    Recipient,
    Contract,
}

impl AllowKind {
    fn as_str(self) -> &'static str {
        match self {
            Self::Recipient => "recipient",
            Self::Contract => "contract",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Allowed {
    pub kind: AllowKind,
    pub chain_key: String,
    pub address: String,
}

/// A permit to write: limits as exact digits and a scale, times ISO UTC.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewRun {
    pub id: String,
    pub project_id: Option<String>,
    pub max_usd: (String, u32),
    pub max_actions: u32,
    pub deadline: String,
    pub approved_at: String,
    pub wallet_ids: Vec<String>,
    pub allow: Vec<Allowed>,
    /// The run this one retries or goes on with (RN01b).
    pub retry_of: Option<String>,
    /// The plugin and the version a run of a plugin is pinned to (PL02).
    pub plugin: Option<RunPlugin>,
}

/// A plugin and the whole code hash of its version: the run runs that version even after an update (PL02).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RunPlugin {
    pub plugin_id: String,
    pub code_hash: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RunRecord {
    pub project_id: Option<String>,
    pub status: RunStatus,
    pub stop_reason: Option<String>,
    pub max_usd: (String, u32),
    pub max_actions: u32,
    pub spent_usd: (String, u32),
    pub actions_done: u32,
    pub finished_at: Option<String>,
    pub approved_at: String,
    pub deadline: String,
    pub retry_of: Option<String>,
    pub plugin: Option<RunPlugin>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RunStop {
    pub status: RunStatus,
    pub reason: String,
    pub at: String,
    /// The line that says why (written in the same transaction).
    pub event: EventRow,
}

/// The end of a run: its final status, the time and the closing line (RN01b).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RunEnd {
    pub status: RunStatus,
    pub at: String,
    pub event: EventRow,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RunEvent {
    /// The item the event is about, if any (RN01b).
    pub item: Option<String>,
    pub ts: String,
    pub level: String,
    pub step: String,
    pub message: String,
    /// The attempt its target was on (L02); `None` for a line about the whole run.
    pub attempt: Option<u32>,
}

/// The items of a run cut short (RN01b): a waiting target did not start; one in flight that was given a
/// signature may have sent it, so it is failed (never run again by «resume»), one without a signature did not.
const SETTLE_INTERRUPTED: &str = "UPDATE run_items SET \
    status = CASE WHEN status = 'running' AND actions > 0 THEN 'failed' ELSE 'stopped' END, \
    error = CASE WHEN status = 'running' AND actions > 0 THEN 'interrupted' ELSE error END \
    WHERE run_id = ?1 AND status IN ('queued', 'running')";

#[derive(Debug, Clone)]
pub struct Runs(pub(super) Database);

const INSERT_RUN: &str = "INSERT INTO runs (id, project_id, status, max_usd_raw, max_usd_decimals, max_actions, \
    deadline, spent_usd_raw, spent_usd_decimals, actions_done, approved_at, started_at, retry_of, plugin_id, \
    plugin_hash) VALUES (?1, ?2, 'running', ?3, ?4, ?5, ?6, '0', 0, 0, ?7, ?7, ?8, ?9, ?10)";

impl Runs {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    /// The run, a `queued` item per wallet and the allow list, all or nothing.
    pub fn create(&self, run: &NewRun) -> Result<(), DbError> {
        self.0.with(|conn| {
            let tx = conn.transaction()?;
            tx.execute(
                INSERT_RUN,
                params![
                    run.id,
                    run.project_id,
                    run.max_usd.0,
                    run.max_usd.1,
                    run.max_actions,
                    run.deadline,
                    run.approved_at,
                    run.retry_of,
                    run.plugin.as_ref().map(|pin| &pin.plugin_id),
                    run.plugin.as_ref().map(|pin| &pin.code_hash)
                ],
            )?;
            for wallet in &run.wallet_ids {
                tx.execute(
                    "INSERT INTO run_items (id, run_id, wallet_id, status) VALUES (?1, ?2, ?3, 'queued')",
                    params![new_id(), run.id, wallet],
                )?;
            }
            for allowed in &run.allow {
                tx.execute(
                    "INSERT INTO run_allowlist (id, run_id, kind, chain_key, address) VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![new_id(), run.id, allowed.kind.as_str(), allowed.chain_key, allowed.address],
                )?;
            }
            tx.commit()?;
            Ok(())
        })
    }

    pub fn get(&self, id: &str) -> Result<RunRecord, DbError> {
        let row = self.0.with(|conn| {
            Ok(conn
                .query_row(
                    "SELECT status, stop_reason, max_usd_raw, max_usd_decimals, max_actions, spent_usd_raw, \
                     spent_usd_decimals, actions_done, finished_at, project_id, approved_at, deadline, retry_of, \
                     plugin_id, plugin_hash FROM runs WHERE id = ?1",
                    [id],
                    |row| {
                        Ok((
                            row.get::<_, String>(0)?,
                            RunRecord {
                                project_id: row.get(9)?,
                                status: RunStatus::Running,
                                stop_reason: row.get(1)?,
                                max_usd: (row.get(2)?, row.get(3)?),
                                max_actions: row.get(4)?,
                                spent_usd: (row.get(5)?, row.get(6)?),
                                actions_done: row.get(7)?,
                                finished_at: row.get(8)?,
                                approved_at: row.get::<_, Option<String>>(10)?.unwrap_or_default(),
                                deadline: row.get::<_, Option<String>>(11)?.unwrap_or_default(),
                                retry_of: row.get(12)?,
                                plugin: row
                                    .get::<_, Option<String>>(13)?
                                    .zip(row.get::<_, Option<String>>(14)?)
                                    .map(|(plugin_id, code_hash)| RunPlugin { plugin_id, code_hash }),
                            },
                        ))
                    },
                )
                .optional()?)
        })?;
        let (status, record) = row.ok_or(DbError::NotFound)?;
        Ok(RunRecord {
            status: RunStatus::parse(&status)?,
            ..record
        })
    }

    /// The id of the newest run (by its approval), if any.
    pub fn latest_id(&self) -> Result<Option<String>, DbError> {
        self.0.with(|conn| {
            Ok(conn
                .query_row(
                    "SELECT id FROM runs ORDER BY approved_at DESC, rowid DESC LIMIT 1",
                    [],
                    |row| row.get(0),
                )
                .optional()?)
        })
    }

    pub fn wallets_of(&self, id: &str) -> Result<Vec<String>, DbError> {
        self.strings(
            "SELECT wallet_id FROM run_items WHERE run_id = ?1 AND wallet_id IS NOT NULL ORDER BY rowid",
            id,
        )
    }

    pub fn allow_list(&self, id: &str) -> Result<Vec<Allowed>, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare(
                "SELECT kind, chain_key, address FROM run_allowlist WHERE run_id = ?1 ORDER BY rowid",
            )?;
            let rows = query.query_map([id], |row| {
                let kind: String = row.get(0)?;
                Ok(Allowed {
                    kind: if kind == "contract" {
                        AllowKind::Contract
                    } else {
                        AllowKind::Recipient
                    },
                    chain_key: row.get(1)?,
                    address: row.get(2)?,
                })
            })?;
            Ok(rows.collect::<Result<_, _>>()?)
        })
    }

    /// What the run has used: the exact spend and the number of actions.
    pub fn record_tally(&self, id: &str, spent: (&str, u32), actions: u32) -> Result<(), DbError> {
        self.0.with(|conn| {
            conn.execute(
                "UPDATE runs SET spent_usd_raw = ?2, spent_usd_decimals = ?3, actions_done = ?4 WHERE id = ?1",
                params![id, spent.0, spent.1, actions],
            )?;
            Ok(())
        })
    }

    /// Ends the run with its reason and writes the reason as an event, in one transaction.
    pub fn stop(&self, id: &str, stop: &RunStop) -> Result<(), DbError> {
        self.0.with(|conn| {
            let tx = conn.transaction()?;
            tx.execute(
                "UPDATE runs SET status = ?2, stop_reason = ?3, finished_at = ?4 WHERE id = ?1",
                params![id, stop.status.as_str(), stop.reason, stop.at],
            )?;
            insert_row(&tx, id, &stop.event)?;
            tx.commit()?;
            Ok(())
        })
    }

    /// Ends a run of one action with its final status and an event, in one transaction (W07).
    pub fn finish(&self, id: &str, end: &RunEnd) -> Result<(), DbError> {
        self.0.with(|conn| {
            let tx = conn.transaction()?;
            tx.execute(
                "UPDATE runs SET status = ?2, finished_at = ?3 WHERE id = ?1",
                params![id, end.status.as_str(), end.at],
            )?;
            insert_row(&tx, id, &end.event)?;
            tx.commit()?;
            Ok(())
        })
    }

    /// Runs still `running` that this process does not hold (`keep`) lost their keys with the process that
    /// allowed them: they become `interrupted`. Returns how many.
    pub fn interrupt_running(&self, at: &str, keep: &[String]) -> Result<usize, DbError> {
        self.0.with(|conn| {
            let tx = conn.transaction()?;
            let mut ids: Vec<String> = {
                let mut query =
                    tx.prepare("SELECT id FROM runs WHERE status IN ('running', 'paused')")?;
                let rows = query.query_map([], |row| row.get(0))?;
                rows.collect::<Result<_, _>>()?
            };
            ids.retain(|id| !keep.contains(id));
            for id in &ids {
                tx.execute(
                    "UPDATE runs SET status = 'interrupted', stop_reason = 'interrupted', finished_at = ?2 \
                     WHERE id = ?1",
                    params![id, at],
                )?;
                tx.execute(SETTLE_INTERRUPTED, [id])?;
                insert_event(&tx, id, None, at, ("warn", "run"), ("interrupted", None))?;
            }
            tx.commit()?;
            Ok(ids.len())
        })
    }

    fn strings(&self, sql: &str, id: &str) -> Result<Vec<String>, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare(sql)?;
            let rows = query.query_map([id], |row| row.get(0))?;
            Ok(rows.collect::<Result<_, _>>()?)
        })
    }
}

pub(super) fn insert_row(
    conn: &rusqlite::Connection,
    run_id: &str,
    row: &EventRow,
) -> rusqlite::Result<usize> {
    insert_event(
        conn,
        run_id,
        row.item.as_deref(),
        &row.ts,
        (row.level, &row.step),
        (&row.message, row.attempt),
    )
}

/// One line of a run's log; `item` names the target it is about.
fn insert_event(
    conn: &rusqlite::Connection,
    run_id: &str,
    item: Option<&str>,
    ts: &str,
    (level, step): (&str, &str),
    (message, attempt): (&str, Option<u32>),
) -> rusqlite::Result<usize> {
    conn.execute(
        "INSERT INTO run_events (id, run_id, item_id, ts, level, step, message, attempt) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![new_id(), run_id, item, ts, level, step, message, attempt],
    )
}
