//! Projects (J01, ADR 0074): name, description, status and networks, created, edited and deleted. Tasks and
//! their marks belong to J02; deleting a project takes them (`CASCADE`), a project with runs stays (`RESTRICT`).
//! There is no table of the profiles a project involves (ADR 0009): every profile counts.

use rusqlite::{Connection, OptionalExtension};

use super::error::DbError;
use super::handle::Database;
use super::ids::new_id;

/// A project as «New project» and «Edit project» give it. `status` and `chains` are checked by the command.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewProject {
    pub name: String,
    pub description: String,
    pub status: String,
    /// Network families (`evm`, `bitcoin`…), in the order the person ticked them.
    pub chains: Vec<String>,
}

/// One project of the list.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProjectSummary {
    pub id: String,
    pub name: String,
    pub description: String,
    pub status: String,
    pub chains: Vec<String>,
    pub tasks: u32,
    /// Plugins the tasks are attached to, each once (J02).
    pub plugins: u32,
    /// Profiles that have every task of the project marked; none when it has no tasks.
    pub done: u32,
    /// Every profile (no participation table yet, ADR 0009).
    pub total: u32,
    /// The latest of creation, the last edit and the last task mark.
    pub updated_at: String,
}

#[derive(Debug, Clone)]
pub struct Projects(Database);

const TASKS: &str = "(SELECT count(*) FROM project_tasks t WHERE t.project_id = p.id)";

fn list_query() -> String {
    format!(
        "SELECT p.id, p.name, p.description, p.status, {TASKS}, \
         (SELECT count(DISTINCT t.plugin_id) FROM project_tasks t WHERE t.project_id = p.id), \
         (SELECT count(*) FROM profiles pr WHERE {TASKS} > 0 AND \
            (SELECT count(DISTINCT c.task_id) FROM task_completions c \
             WHERE c.project_id = p.id AND c.profile_id = pr.id) = {TASKS}), \
         (SELECT count(*) FROM profiles), \
         max(p.created_at, coalesce(p.updated_at, ''), \
             coalesce((SELECT max(c.completed_at) FROM task_completions c WHERE c.project_id = p.id), '')) \
         FROM projects p ORDER BY p.created_at, p.rowid"
    )
}

fn chains_of(conn: &Connection, id: &str) -> Result<Vec<String>, DbError> {
    let mut query = conn
        .prepare("SELECT chain_key FROM project_networks WHERE project_id = ?1 ORDER BY rowid")?;
    let rows = query.query_map([id], |row| row.get(0))?;
    Ok(rows.collect::<Result<_, _>>()?)
}

fn put_chains(conn: &Connection, id: &str, chains: &[String]) -> Result<(), DbError> {
    conn.execute("DELETE FROM project_networks WHERE project_id = ?1", [id])?;
    for chain in chains {
        conn.execute(
            "INSERT INTO project_networks (id, project_id, chain_key) VALUES (?1, ?2, ?3)",
            (new_id(), id, chain),
        )?;
    }
    Ok(())
}

fn found(changed: usize) -> Result<(), DbError> {
    if changed == 0 {
        Err(DbError::NotFound)
    } else {
        Ok(())
    }
}

impl Projects {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    pub fn create(&self, project: NewProject) -> Result<String, DbError> {
        let id = new_id();
        self.0.with(|conn| {
            conn.execute(
                "INSERT INTO projects (id, name, description, status) VALUES (?1, ?2, ?3, ?4)",
                (&id, &project.name, &project.description, &project.status),
            )?;
            put_chains(conn, &id, &project.chains)
        })?;
        Ok(id)
    }

    /// Replaces every field and the networks and stamps the edit; `NotFound` for an unknown project.
    pub fn update(&self, id: &str, project: &NewProject) -> Result<(), DbError> {
        self.0.with(|conn| {
            found(conn.execute(
                "UPDATE projects SET name = ?2, description = ?3, status = ?4, \
                 updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?1",
                (id, &project.name, &project.description, &project.status),
            )?)?;
            put_chains(conn, id, &project.chains)
        })
    }

    /// Every project in the order it was made.
    pub fn list(&self) -> Result<Vec<ProjectSummary>, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare(&list_query())?;
            let rows = query.query_map([], |row| {
                Ok(ProjectSummary {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    description: row.get(2)?,
                    status: row.get(3)?,
                    chains: Vec::new(),
                    tasks: row.get(4)?,
                    plugins: row.get(5)?,
                    done: row.get(6)?,
                    total: row.get(7)?,
                    updated_at: row.get(8)?,
                })
            })?;
            let mut list: Vec<ProjectSummary> = rows.collect::<Result<_, _>>()?;
            for project in &mut list {
                project.chains = chains_of(conn, &project.id)?;
            }
            Ok(list)
        })
    }

    pub fn exists(&self, id: &str) -> Result<bool, DbError> {
        self.0.with(|conn| {
            Ok(conn
                .query_row("SELECT 1 FROM projects WHERE id = ?1", [id], |_| Ok(()))
                .optional()?
                .is_some())
        })
    }

    /// Whether any run belongs to the project: its history keeps the project (`RESTRICT`).
    pub fn has_runs(&self, id: &str) -> Result<bool, DbError> {
        self.0.with(|conn| {
            Ok(conn
                .query_row(
                    "SELECT 1 FROM runs WHERE project_id = ?1 LIMIT 1",
                    [id],
                    |_| Ok(()),
                )
                .optional()?
                .is_some())
        })
    }

    /// The tasks and the task marks a deletion takes, for the log.
    pub fn deletion_counts(&self, id: &str) -> Result<(u32, u32), DbError> {
        self.0.with(|conn| {
            Ok(conn.query_row(
                "SELECT (SELECT count(*) FROM project_tasks WHERE project_id = ?1), \
                        (SELECT count(*) FROM task_completions WHERE project_id = ?1)",
                [id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )?)
        })
    }

    /// The notes of the project (J03); `NotFound` for an unknown project.
    pub fn notes(&self, id: &str) -> Result<String, DbError> {
        self.0.with(|conn| {
            conn.query_row("SELECT notes FROM projects WHERE id = ?1", [id], |r| {
                r.get(0)
            })
            .optional()?
            .ok_or(DbError::NotFound)
        })
    }

    /// Replaces the notes; not an edit of the project (`updated_at` stays), as the notes of a profile (P03).
    pub fn save_notes(&self, id: &str, notes: &str) -> Result<(), DbError> {
        self.0.with(|conn| {
            found(conn.execute("UPDATE projects SET notes = ?2 WHERE id = ?1", (id, notes))?)
        })
    }

    /// Takes the tasks, networks and marks with it; `NotFound` for an unknown project.
    pub fn delete(&self, id: &str) -> Result<(), DbError> {
        self.0
            .with(|conn| found(conn.execute("DELETE FROM projects WHERE id = ?1", [id])?))
    }
}
