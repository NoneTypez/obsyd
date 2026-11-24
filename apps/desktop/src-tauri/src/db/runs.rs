//! `runs` of a permit (RN01a, ADR 0051): the run with its limits, its wallets (`run_items`) and its allow list in
//! one transaction; the exact tally; a stop with its reason and an event; runs a restart cut short.

use rusqlite::{OptionalExtension, params};

use super::error::DbError;
use super::handle::Database;
use super::ids::new_id;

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
}

impl RunStatus {
    fn as_str(self) -> &'static str {
        match self {
            Self::Running => "running",
            Self::Limit => "limit",
            Self::Interrupted => "interrupted",
            Self::Done => "done",
            Self::Failed => "failed",
            Self::Stopped => "stopped",
        }
    }

    fn parse(text: &str) -> Result<Self, DbError> {
        [
            Self::Running,
            Self::Limit,
            Self::Interrupted,
            Self::Done,
            Self::Failed,
            Self::Stopped,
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
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RunRecord {
    pub status: RunStatus,
    pub stop_reason: Option<String>,
    pub max_usd: (String, u32),
    pub max_actions: u32,
    pub spent_usd: (String, u32),
    pub actions_done: u32,
    pub finished_at: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RunStop {
    pub status: RunStatus,
    pub reason: String,
    pub at: String,
    pub message: String,
}

/// The end of a run of one action: its status, time, event level and message (W07).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RunEnd {
    pub status: RunStatus,
    pub at: String,
    /// The step of the closing event: `transfer` (W07) or `order` (E07).
    pub step: &'static str,
    pub level: &'static str,
    pub message: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RunEvent {
    pub ts: String,
    pub level: String,
    pub step: String,
    pub message: String,
}

#[derive(Debug, Clone)]
pub struct Runs(Database);

const INSERT_RUN: &str = "INSERT INTO runs (id, project_id, status, max_usd_raw, max_usd_decimals, max_actions, \
    deadline, spent_usd_raw, spent_usd_decimals, actions_done, approved_at, started_at) \
    VALUES (?1, ?2, 'running', ?3, ?4, ?5, ?6, '0', 0, 0, ?7, ?7)";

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
                    run.approved_at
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
                     spent_usd_decimals, actions_done, finished_at FROM runs WHERE id = ?1",
                    [id],
                    |row| {
                        Ok((
                            row.get::<_, String>(0)?,
                            RunRecord {
                                status: RunStatus::Running,
                                stop_reason: row.get(1)?,
                                max_usd: (row.get(2)?, row.get(3)?),
                                max_actions: row.get(4)?,
                                spent_usd: (row.get(5)?, row.get(6)?),
                                actions_done: row.get(7)?,
                                finished_at: row.get(8)?,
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
            insert_event(&tx, id, &stop.at, "error", "limit", &stop.message)?;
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
            insert_event(&tx, id, &end.at, end.level, end.step, &end.message)?;
            tx.commit()?;
            Ok(())
        })
    }

    pub fn event(
        &self,
        id: &str,
        ts: &str,
        level: &str,
        step: &str,
        message: &str,
    ) -> Result<(), DbError> {
        self.0.with(|conn| {
            insert_event(conn, id, ts, level, step, message)?;
            Ok(())
        })
    }

    pub fn events(&self, id: &str) -> Result<Vec<RunEvent>, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare(
                "SELECT ts, level, step, message FROM run_events WHERE run_id = ?1 ORDER BY ts, rowid",
            )?;
            let rows = query.query_map([id], |row| {
                Ok(RunEvent {
                    ts: row.get(0)?,
                    level: row.get(1)?,
                    step: row.get(2)?,
                    message: row.get(3)?,
                })
            })?;
            Ok(rows.collect::<Result<_, _>>()?)
        })
    }

    /// Runs still `running` that this process does not hold (`keep`) lost their keys with the process that
    /// allowed them: they become `interrupted`. Returns how many.
    pub fn interrupt_running(&self, at: &str, keep: &[String]) -> Result<usize, DbError> {
        self.0.with(|conn| {
            let tx = conn.transaction()?;
            let mut ids: Vec<String> = {
                let mut query = tx.prepare("SELECT id FROM runs WHERE status = 'running'")?;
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
            }
            tx.commit()?;
            Ok(ids.len())
        })
    }

    /// The wallets among `wallet_ids` that a running run uses, in the order asked.
    pub fn busy_wallets(&self, wallet_ids: &[String]) -> Result<Vec<String>, DbError> {
        let mut busy = Vec::new();
        for wallet in wallet_ids {
            let used = self.0.with(|conn| {
                Ok(conn
                    .query_row(
                        "SELECT 1 FROM run_items JOIN runs ON runs.id = run_items.run_id \
                         WHERE run_items.wallet_id = ?1 AND runs.status = 'running' LIMIT 1",
                        [wallet],
                        |_| Ok(()),
                    )
                    .optional()?)
            })?;
            if used.is_some() {
                busy.push(wallet.clone());
            }
        }
        Ok(busy)
    }

    /// The profiles among `profile_ids` that a running run has an item of, in the order asked (P02).
    pub fn busy_profiles(&self, profile_ids: &[String]) -> Result<Vec<String>, DbError> {
        let mut busy = Vec::new();
        for profile in profile_ids {
            let used = self.0.with(|conn| {
                Ok(conn
                    .query_row(
                        "SELECT 1 FROM run_items JOIN runs ON runs.id = run_items.run_id \
                         WHERE run_items.profile_id = ?1 AND runs.status = 'running' LIMIT 1",
                        [profile],
                        |_| Ok(()),
                    )
                    .optional()?)
            })?;
            if used.is_some() {
                busy.push(profile.clone());
            }
        }
        Ok(busy)
    }

    fn strings(&self, sql: &str, id: &str) -> Result<Vec<String>, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare(sql)?;
            let rows = query.query_map([id], |row| row.get(0))?;
            Ok(rows.collect::<Result<_, _>>()?)
        })
    }
}

fn insert_event(
    conn: &rusqlite::Connection,
    run_id: &str,
    ts: &str,
    level: &str,
    step: &str,
    message: &str,
) -> rusqlite::Result<usize> {
    conn.execute(
        "INSERT INTO run_events (id, run_id, ts, level, step, message) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![new_id(), run_id, ts, level, step, message],
    )
}
