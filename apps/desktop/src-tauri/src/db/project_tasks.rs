//! The checklist of a project (J02, ADR 0075): its tasks in order, each with its plugin or none and the number of
//! profiles that marked it. The order has no gaps (`order_index` 0, 1, 2…, unique in a project); a change that
//! takes several statements runs in a savepoint, so it is whole inside a caller's batch and on its own. Every change
//! stamps the project's edit time («Updated» of the list, J01). A deleted plugin leaves its tasks without a plugin
//! (`ON DELETE SET NULL`, ADR 0020).

use rusqlite::{Connection, OptionalExtension};

use super::error::DbError;
use super::handle::Database;
use super::ids::new_id;

/// The plugin a task is attached to, or one that can be chosen.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TaskPlugin {
    pub id: String,
    pub name: String,
    pub version: String,
}

/// One task of the checklist.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProjectTask {
    pub id: String,
    pub label: String,
    pub plugin: Option<TaskPlugin>,
    /// Profiles that marked the task, each once.
    pub done: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TaskMove {
    Up,
    Down,
}

#[derive(Debug, Clone)]
pub struct ProjectTasks(Database);

const STAMP: &str =
    "UPDATE projects SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?1";

const LIST: &str = "SELECT t.id, t.label, g.id, g.name, g.version, \
     (SELECT count(DISTINCT c.profile_id) FROM task_completions c WHERE c.task_id = t.id) \
     FROM project_tasks t LEFT JOIN plugins g ON g.id = t.plugin_id \
     WHERE t.project_id = ?1 ORDER BY t.order_index";

fn task_of(row: &rusqlite::Row<'_>) -> rusqlite::Result<ProjectTask> {
    let plugin_id: Option<String> = row.get(2)?;
    let plugin = match plugin_id {
        Some(id) => Some(TaskPlugin {
            id,
            name: row.get(3)?,
            version: row.get(4)?,
        }),
        None => None,
    };
    Ok(ProjectTask {
        id: row.get(0)?,
        label: row.get(1)?,
        plugin,
        done: row.get(5)?,
    })
}

/// The project and the place of a task; `NotFound` for an unknown one.
fn place_of(conn: &Connection, task: &str) -> Result<(String, u32), DbError> {
    conn.query_row(
        "SELECT project_id, order_index FROM project_tasks WHERE id = ?1",
        [task],
        |row| Ok((row.get(0)?, row.get(1)?)),
    )
    .optional()?
    .ok_or(DbError::NotFound)
}

fn task_at(conn: &Connection, project: &str, order: u32) -> Result<Option<String>, DbError> {
    Ok(conn
        .query_row(
            "SELECT id FROM project_tasks WHERE project_id = ?1 AND order_index = ?2",
            (project, order),
            |row| row.get(0),
        )
        .optional()?)
}

fn set_order(conn: &Connection, task: &str, order: u32) -> Result<(), DbError> {
    conn.execute(
        "UPDATE project_tasks SET order_index = ?2 WHERE id = ?1",
        (task, order),
    )?;
    Ok(())
}

/// Swaps two places through a free one past the end: the order is unique and never negative.
fn swap(conn: &Connection, project: &str, a: (&str, u32), b: (&str, u32)) -> Result<(), DbError> {
    let free: u32 = conn.query_row(
        "SELECT max(order_index) + 1 FROM project_tasks WHERE project_id = ?1",
        [project],
        |row| row.get(0),
    )?;
    set_order(conn, a.0, free)?;
    set_order(conn, b.0, a.1)?;
    set_order(conn, a.0, b.1)
}

/// Moves every task after `order` one place up, from the nearest, so each lands on a free place.
fn close_gap(conn: &Connection, project: &str, order: u32) -> Result<(), DbError> {
    let mut query = conn.prepare(
        "SELECT id, order_index FROM project_tasks WHERE project_id = ?1 AND order_index > ?2 \
         ORDER BY order_index",
    )?;
    let after: Vec<(String, u32)> = query
        .query_map((project, order), |row| Ok((row.get(0)?, row.get(1)?)))?
        .collect::<Result<_, _>>()?;
    for (id, place) in after {
        set_order(conn, &id, place - 1)?;
    }
    Ok(())
}

impl ProjectTasks {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    /// The tasks of a project in their order.
    pub fn list(&self, project: &str) -> Result<Vec<ProjectTask>, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare(LIST)?;
            let rows = query.query_map([project], task_of)?;
            Ok(rows.collect::<Result<_, _>>()?)
        })
    }

    /// The plugins a task can be attached to: the enabled ones, by name.
    pub fn plugins(&self) -> Result<Vec<TaskPlugin>, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare(
                "SELECT id, name, version FROM plugins WHERE enabled = 1 ORDER BY name, version",
            )?;
            let rows = query.query_map([], |row| {
                Ok(TaskPlugin {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    version: row.get(2)?,
                })
            })?;
            Ok(rows.collect::<Result<_, _>>()?)
        })
    }

    /// A task at the end of the checklist; an unknown project or plugin is a `ForeignKey` violation.
    pub fn add(&self, project: &str, label: &str, plugin: Option<&str>) -> Result<String, DbError> {
        let id = new_id();
        self.0.with(|conn| {
            let tx = conn.savepoint()?;
            tx.execute(
                "INSERT INTO project_tasks (id, project_id, label, order_index, plugin_id) \
                 VALUES (?1, ?2, ?3, \
                   (SELECT coalesce(max(order_index) + 1, 0) FROM project_tasks WHERE project_id = ?2), ?4)",
                (&id, project, label, plugin),
            )?;
            tx.execute(STAMP, [project])?;
            Ok(tx.commit()?)
        })?;
        Ok(id)
    }

    /// Replaces the label and the plugin (`None`: marked by hand).
    pub fn update(&self, task: &str, label: &str, plugin: Option<&str>) -> Result<(), DbError> {
        self.0.with(|conn| {
            let tx = conn.savepoint()?;
            let (project, _) = place_of(&tx, task)?;
            tx.execute(
                "UPDATE project_tasks SET label = ?2, plugin_id = ?3 WHERE id = ?1",
                (task, label, plugin),
            )?;
            tx.execute(STAMP, [&project])?;
            Ok(tx.commit()?)
        })
    }

    /// Deletes the task and its marks (`CASCADE`) and closes the gap; returns the number of marks taken.
    pub fn delete(&self, task: &str) -> Result<u32, DbError> {
        self.0.with(|conn| {
            let tx = conn.savepoint()?;
            let (project, order) = place_of(&tx, task)?;
            let marks: u32 = tx.query_row(
                "SELECT count(*) FROM task_completions WHERE task_id = ?1",
                [task],
                |row| row.get(0),
            )?;
            tx.execute("DELETE FROM project_tasks WHERE id = ?1", [task])?;
            close_gap(&tx, &project, order)?;
            tx.execute(STAMP, [&project])?;
            tx.commit()?;
            Ok(marks)
        })
    }

    /// Swaps the task with its neighbour; `false` when it already stands first (up) or last (down).
    pub fn move_task(&self, task: &str, direction: TaskMove) -> Result<bool, DbError> {
        self.0.with(|conn| {
            let tx = conn.savepoint()?;
            let (project, order) = place_of(&tx, task)?;
            let target = match direction {
                TaskMove::Up => order.checked_sub(1),
                TaskMove::Down => order.checked_add(1),
            };
            let neighbour = match target {
                Some(place) => task_at(&tx, &project, place)?.map(|id| (id, place)),
                None => None,
            };
            let Some((other, place)) = neighbour else {
                return Ok(false);
            };
            swap(&tx, &project, (task, order), (&other, place))?;
            tx.execute(STAMP, [&project])?;
            tx.commit()?;
            Ok(true)
        })
    }

    /// The project a task belongs to, for the log; `None` for an unknown task.
    pub fn project_of(&self, task: &str) -> Result<Option<String>, DbError> {
        self.0.with(|conn| match place_of(conn, task) {
            Ok((project, _)) => Ok(Some(project)),
            Err(DbError::NotFound) => Ok(None),
            Err(error) => Err(error),
        })
    }
}
