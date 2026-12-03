//! The statistics and the To Do list of the dashboard (B04, ADR 0106): counts of what the vault holds and of the
//! runs of projects that ended in the last seven days, and the tasks of projects that go on with profiles that
//! have not marked them. A read of the core's own tables: no address, key or amount.

use super::error::DbError;
use super::handle::Database;

/// The tasks the To Do tile lists at most; the tile shows a few, the rest scroll.
pub const TODO_TASKS: usize = 50;

/// What the statistics tile counts.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct DashboardCounts {
    pub profiles: u32,
    /// Network families the vault has wallets in (an EVM wallet is one family for every EVM network).
    pub networks: u32,
    /// Main and sub-accounts of every exchange.
    pub exchange_accounts: u32,
    /// Runs of projects that ended `done` in the last seven days.
    pub runs_done: u32,
    /// Runs of projects that ended with errors, failed or were interrupted in the last seven days.
    pub runs_with_errors: u32,
}

/// A task of a project that goes on, with the profiles that have not marked it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TodoTask {
    pub task_id: String,
    pub task: String,
    pub project_id: String,
    pub project: String,
    pub left: u32,
    pub total: u32,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DashboardTilesSummary {
    pub stats: DashboardCounts,
    pub todo: Vec<TodoTask>,
}

#[derive(Debug, Clone)]
pub struct DashboardTiles(Database);

const COUNTS: &str = "SELECT (SELECT count(*) FROM profiles), \
     (SELECT count(DISTINCT chain_key) FROM wallets), \
     (SELECT count(*) FROM exchange_accounts), \
     (SELECT count(*) FROM runs WHERE project_id IS NOT NULL AND status = 'done' AND finished_at IS NOT NULL \
        AND julianday(finished_at) >= julianday(?1) - 7), \
     (SELECT count(*) FROM runs WHERE project_id IS NOT NULL \
        AND status IN ('done_errors', 'failed', 'interrupted') AND finished_at IS NOT NULL \
        AND julianday(finished_at) >= julianday(?1) - 7)";

/// Projects newest touched first (created, edited or last marked, as `updatedAt` of the projects list), tasks in
/// the order of the checklist; a task every profile marked is left out.
const TODO: &str = "SELECT t.id, t.label, p.id, p.name, \
     (SELECT count(DISTINCT c.profile_id) FROM task_completions c WHERE c.task_id = t.id) AS done \
     FROM project_tasks t JOIN projects p ON p.id = t.project_id \
     WHERE p.status <> 'ended' AND done < ?1 \
     ORDER BY max(julianday(coalesce(p.updated_at, p.created_at)), \
        coalesce((SELECT max(julianday(c.completed_at)) FROM task_completions c WHERE c.project_id = p.id), 0)) DESC, \
        p.rowid, t.order_index \
     LIMIT ?2";

impl DashboardTiles {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    /// `now` is the core's clock (ISO UTC): the seven days end there.
    pub fn read(&self, now: &str) -> Result<DashboardTilesSummary, DbError> {
        self.0.with(|conn| {
            let stats = conn.query_row(COUNTS, [now], |row| {
                Ok(DashboardCounts {
                    profiles: row.get(0)?,
                    networks: row.get(1)?,
                    exchange_accounts: row.get(2)?,
                    runs_done: row.get(3)?,
                    runs_with_errors: row.get(4)?,
                })
            })?;
            let total = stats.profiles;
            let limit = i64::try_from(TODO_TASKS).map_err(|_| DbError::Corrupt)?;
            let mut statement = conn.prepare(TODO)?;
            let todo = statement
                .query_map(rusqlite::params![total, limit], |row| {
                    let done: u32 = row.get(4)?;
                    Ok(TodoTask {
                        task_id: row.get(0)?,
                        task: row.get(1)?,
                        project_id: row.get(2)?,
                        project: row.get(3)?,
                        left: total.saturating_sub(done),
                        total,
                    })
                })?
                .collect::<Result<Vec<_>, _>>()?;
            Ok(DashboardTilesSummary { stats, todo })
        })
    }
}
