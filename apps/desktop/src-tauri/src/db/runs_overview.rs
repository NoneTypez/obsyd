//! The runs list (RN02, ADR 0086): every run of a project, newest first, with its project's and plugin's names,
//! the exact tally against its limits and its times. Runs without a project (a single transfer, a batch, exchange
//! runs) have their own screens and are not listed. No address, secret or hash is read.

use rusqlite::Row;

use super::{DbError, RunStatus, Runs};

/// The targets of a run: all of them, those that failed and those that did not start (stopped before their turn).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct RunTargets {
    pub total: u32,
    pub failed: u32,
    pub stopped: u32,
}

/// One run of a project; `plugin` is none when the plugin was deleted, `started_at` is the creation of a run that
/// has not started yet. Money is exact digits and a scale.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RunSummary {
    pub id: String,
    pub project: String,
    pub plugin: Option<String>,
    pub status: RunStatus,
    pub actions_done: u32,
    pub max_actions: Option<u32>,
    pub spent: Option<(String, u32)>,
    pub max_usd: Option<(String, u32)>,
    pub started_at: String,
    pub finished_at: Option<String>,
    pub deadline: Option<String>,
    pub targets: RunTargets,
}

const OVERVIEW: &str = "SELECT r.id, p.name, g.name, r.status, r.actions_done, r.max_actions, \
     r.spent_usd_raw, r.spent_usd_decimals, r.max_usd_raw, r.max_usd_decimals, \
     coalesce(r.started_at, r.created_at) AS at, r.finished_at, r.deadline, \
     (SELECT count(*) FROM run_items i WHERE i.run_id = r.id), \
     (SELECT count(*) FROM run_items i WHERE i.run_id = r.id AND i.status = 'failed'), \
     (SELECT count(*) FROM run_items i WHERE i.run_id = r.id AND i.status = 'stopped') \
     FROM runs r JOIN projects p ON p.id = r.project_id LEFT JOIN plugins g ON g.id = r.plugin_id \
     ORDER BY at DESC, r.id";

fn money(row: &Row<'_>, raw: usize) -> rusqlite::Result<Option<(String, u32)>> {
    let digits: Option<String> = row.get(raw)?;
    let scale: Option<u32> = row.get(raw + 1)?;
    Ok(digits.zip(scale))
}

fn summary(row: &Row<'_>) -> rusqlite::Result<(RunSummary, String)> {
    let summary = RunSummary {
        id: row.get(0)?,
        project: row.get(1)?,
        plugin: row.get(2)?,
        status: RunStatus::Running,
        actions_done: row.get(4)?,
        max_actions: row.get(5)?,
        spent: money(row, 6)?,
        max_usd: money(row, 8)?,
        started_at: row.get(10)?,
        finished_at: row.get(11)?,
        deadline: row.get(12)?,
        targets: RunTargets {
            total: row.get(13)?,
            failed: row.get(14)?,
            stopped: row.get(15)?,
        },
    };
    Ok((summary, row.get(3)?))
}

impl Runs {
    /// Every run of a project, newest first (by its start, or its creation before a start).
    pub fn overview(&self) -> Result<Vec<RunSummary>, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare(OVERVIEW)?;
            let rows = query
                .query_map([], summary)?
                .collect::<Result<Vec<_>, _>>()?;
            rows.into_iter()
                .map(|(summary, status)| {
                    Ok(RunSummary {
                        status: RunStatus::parse(&status)?,
                        ..summary
                    })
                })
                .collect()
        })
    }
}
