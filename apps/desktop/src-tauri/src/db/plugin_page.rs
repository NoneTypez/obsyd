//! The page of one plugin (PL05, ADR 0085): the projects that use it and its newest runs. A project uses a plugin by
//! a task bound to it or by a run of it; the list counts the same projects (`USED_PROJECTS`).

use rusqlite::{Connection, Row};

use super::{DbError, Plugins, RunStatus};

/// The projects of a plugin's tasks and of its runs, once each (`?1` is the plugin).
pub(super) const USED_PROJECTS: &str = "SELECT project_id FROM project_tasks WHERE plugin_id = ?1 \
     UNION SELECT project_id FROM runs WHERE plugin_id = ?1 AND project_id IS NOT NULL";

/// The newest runs the page shows.
const RECENT_RUNS: u32 = 5;

/// A project that uses the plugin: the labels of its tasks bound to it, in checklist order (none when only a run
/// of it names the plugin).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PluginUse {
    pub project_id: String,
    pub name: String,
    /// `projects.status` as stored.
    pub status: String,
    pub tasks: Vec<String>,
}

/// One run of the plugin: its project's name (none for a run without a project), when it started (its creation
/// before a start), its status and the signatures it gave against its limit.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PluginRunSummary {
    pub id: String,
    pub project: Option<String>,
    pub started_at: String,
    pub status: RunStatus,
    pub actions_done: u32,
    pub max_actions: Option<u32>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PluginDetail {
    pub uses: Vec<PluginUse>,
    pub runs: Vec<PluginRunSummary>,
}

impl Plugins {
    /// The page of a plugin; `NotFound` for an unknown one.
    pub fn detail(&self, id: &str) -> Result<PluginDetail, DbError> {
        self.get(id)?;
        self.0.with(|conn| {
            Ok(PluginDetail {
                uses: uses(conn, id)?,
                runs: runs(conn, id)?,
            })
        })
    }
}

/// Projects with tasks bound to the plugin first, then by name.
fn uses(conn: &Connection, id: &str) -> Result<Vec<PluginUse>, DbError> {
    let sql = format!(
        "SELECT p.id, p.name, p.status, \
         (SELECT count(*) FROM project_tasks t WHERE t.project_id = p.id AND t.plugin_id = ?1) AS bound \
         FROM projects p WHERE p.id IN ({USED_PROJECTS}) ORDER BY bound = 0, p.name, p.id"
    );
    let mut query = conn.prepare(&sql)?;
    let projects = query
        .query_map([id], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?
        .collect::<Result<Vec<(String, String, String)>, _>>()?;
    let mut labels = conn.prepare(
        "SELECT label FROM project_tasks WHERE project_id = ?1 AND plugin_id = ?2 ORDER BY order_index",
    )?;
    let mut out = Vec::with_capacity(projects.len());
    for (project_id, name, status) in projects {
        let tasks = labels
            .query_map([&project_id, id], |row| row.get(0))?
            .collect::<Result<Vec<String>, _>>()?;
        out.push(PluginUse {
            project_id,
            name,
            status,
            tasks,
        });
    }
    Ok(out)
}

fn run_summary(row: &Row<'_>) -> rusqlite::Result<(PluginRunSummary, String)> {
    let summary = PluginRunSummary {
        id: row.get(0)?,
        project: row.get(1)?,
        started_at: row.get(2)?,
        status: RunStatus::Running,
        actions_done: row.get(4)?,
        max_actions: row.get(5)?,
    };
    Ok((summary, row.get(3)?))
}

fn runs(conn: &Connection, id: &str) -> Result<Vec<PluginRunSummary>, DbError> {
    let mut query = conn.prepare(
        "SELECT r.id, p.name, coalesce(r.started_at, r.created_at) AS at, r.status, r.actions_done, r.max_actions \
         FROM runs r LEFT JOIN projects p ON p.id = r.project_id \
         WHERE r.plugin_id = ?1 ORDER BY at DESC, r.id LIMIT ?2",
    )?;
    let rows = query
        .query_map(rusqlite::params![id, RECENT_RUNS], run_summary)?
        .collect::<Result<Vec<_>, _>>()?;
    rows.into_iter()
        .map(|(summary, status)| {
            Ok(PluginRunSummary {
                status: RunStatus::parse(&status)?,
                ..summary
            })
        })
        .collect()
}
