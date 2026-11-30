//! The run card (RN04, ADR 0089): the names of a run of a project, its targets with a name the window shows and
//! its log by pages. A target is named by its profile, else by its wallet's label, else by its wallet's address
//! (a pool wallet; the address is public). The log is read in the order lines were written (`rowid`).

use rusqlite::{OptionalExtension, Row, params};

use super::{DbError, ItemStatus, RunItem, Runs};

/// The project and the plugin a run of a project is named by; `plugin` is none when the plugin was deleted.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RunLabel {
    pub project: String,
    pub plugin: Option<String>,
}

/// One target of a run and its name.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RunTarget {
    pub item: RunItem,
    pub name: String,
}

/// Which lines of a log to read: the newest `limit`, the `limit` before a line, or up to `limit` after one.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct LogPage {
    before: Option<i64>,
    after: Option<i64>,
    limit: u32,
}

impl LogPage {
    pub fn newest(limit: u32) -> Self {
        Self {
            before: None,
            after: None,
            limit,
        }
    }

    pub fn before(seq: i64, limit: u32) -> Self {
        Self {
            before: Some(seq),
            ..Self::newest(limit)
        }
    }

    pub fn after(seq: i64, limit: u32) -> Self {
        Self {
            after: Some(seq),
            ..Self::newest(limit)
        }
    }
}

/// One line of a log with its place (`seq`) and the name of the target it is about.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LogRow {
    pub seq: i64,
    pub ts: String,
    pub level: String,
    pub step: String,
    pub message: String,
    pub target: Option<String>,
}

/// The name of the target of an item: the profile of its wallet or its own, the wallet's label, its address.
pub(super) const TARGET_NAME: &str = "coalesce(\
    (SELECT p.label FROM wallets w JOIN profiles p ON p.id = w.profile_id WHERE w.id = i.wallet_id), \
    (SELECT p.label FROM profiles p WHERE p.id = i.profile_id), \
    (SELECT nullif(w.label, '') FROM wallets w WHERE w.id = i.wallet_id), \
    (SELECT w.address FROM wallets w WHERE w.id = i.wallet_id), '')";

fn item_of(row: &Row<'_>) -> rusqlite::Result<(RunTarget, String)> {
    let target = RunTarget {
        item: RunItem {
            id: row.get(0)?,
            profile_id: row.get(1)?,
            wallet_id: row.get(2)?,
            status: ItemStatus::Queued,
            attempts: row.get(4)?,
            steps_done: row.get(5)?,
            actions: row.get(6)?,
            error: row.get(7)?,
        },
        name: row.get(8)?,
    };
    Ok((target, row.get(3)?))
}

fn log_row(row: &Row<'_>) -> rusqlite::Result<LogRow> {
    Ok(LogRow {
        seq: row.get(0)?,
        ts: row.get(1)?,
        level: row.get(2)?,
        step: row.get(3)?,
        message: row.get(4)?,
        target: row.get(5)?,
    })
}

const LOG: &str = "SELECT e.rowid, e.ts, e.level, e.step, e.message, \
     (SELECT {name} FROM run_items i WHERE i.id = e.item_id) FROM run_events e WHERE e.run_id = ?1";

impl Runs {
    /// The names of a run of a project; none for a run without a project (a transfer, a batch, an exchange run).
    pub fn label(&self, run: &str) -> Result<Option<RunLabel>, DbError> {
        self.0.with(|conn| {
            Ok(conn
                .query_row(
                    "SELECT p.name, g.name FROM runs r JOIN projects p ON p.id = r.project_id \
                     LEFT JOIN plugins g ON g.id = r.plugin_id WHERE r.id = ?1",
                    [run],
                    |row| {
                        Ok(RunLabel {
                            project: row.get(0)?,
                            plugin: row.get(1)?,
                        })
                    },
                )
                .optional()?)
        })
    }

    /// The targets of a run in their order, each with its name.
    pub fn targets(&self, run: &str) -> Result<Vec<RunTarget>, DbError> {
        let sql = format!(
            "SELECT i.id, i.profile_id, i.wallet_id, i.status, i.attempts, i.steps_done, i.actions, i.error, \
             {TARGET_NAME} FROM run_items i WHERE i.run_id = ?1 ORDER BY i.rowid"
        );
        let rows = self.0.with(|conn| {
            let mut query = conn.prepare(&sql)?;
            let rows = query.query_map([run], item_of)?;
            Ok(rows.collect::<Result<Vec<_>, _>>()?)
        })?;
        rows.into_iter()
            .map(|(mut target, status)| {
                target.item.status = ItemStatus::parse(&status)?;
                Ok(target)
            })
            .collect()
    }

    /// A page of a run's log, oldest line first.
    pub fn log_page(&self, run: &str, page: LogPage) -> Result<Vec<LogRow>, DbError> {
        let base = LOG.replace("{name}", TARGET_NAME);
        let limit = i64::from(page.limit);
        self.0.with(|conn| {
            let rows = if let Some(after) = page.after {
                let sql = format!("{base} AND e.rowid > ?2 ORDER BY e.rowid LIMIT ?3");
                let mut query = conn.prepare(&sql)?;
                query
                    .query_map(params![run, after, limit], log_row)?
                    .collect::<Result<Vec<_>, _>>()?
            } else {
                let before = page.before.unwrap_or(i64::MAX);
                let sql = format!("{base} AND e.rowid < ?2 ORDER BY e.rowid DESC LIMIT ?3");
                let mut query = conn.prepare(&sql)?;
                let mut rows = query
                    .query_map(params![run, before, limit], log_row)?
                    .collect::<Result<Vec<_>, _>>()?;
                rows.reverse();
                rows
            };
            Ok(rows)
        })
    }
}
