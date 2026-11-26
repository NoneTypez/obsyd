//! The progress of a project (J03): every profile against every task of the checklist (every profile takes part,
//! Q91), unfinished profiles first, then by name; a task counts as done for a profile when any mark of it exists,
//! with or without a wallet. A mark by hand is one row of `task_completions`; marking the same (task, profile,
//! wallet) again adds nothing (its unique index). The wallets a mark can name are the profiles' wallets in the
//! project's networks (every network when it has none); a pool wallet has no profile and no place in a mark.

use std::collections::HashMap;

use super::error::DbError;
use super::handle::Database;
use super::ids::new_id;

const TASKS: &str =
    "SELECT id, label FROM project_tasks WHERE project_id = ?1 ORDER BY order_index";

const PROFILES: &str =
    "SELECT id, label FROM profiles ORDER BY label COLLATE NOCASE, created_at, rowid";

const DONE: &str =
    "SELECT DISTINCT c.profile_id, c.task_id FROM task_completions c WHERE c.project_id = ?1";

const WALLETS: &str = "SELECT w.id, w.profile_id, w.chain_key FROM wallets w JOIN profiles p ON p.id = w.profile_id \
    WHERE NOT EXISTS (SELECT 1 FROM project_networks n WHERE n.project_id = ?1) \
    OR w.chain_key IN (SELECT n.chain_key FROM project_networks n WHERE n.project_id = ?1) \
    ORDER BY p.label COLLATE NOCASE, p.created_at, p.rowid, w.created_at, w.rowid";

const MARK: &str = "INSERT INTO task_completions (id, project_id, task_id, profile_id, wallet_id, completed_at) \
    SELECT ?1, project_id, id, ?3, ?4, ?5 FROM project_tasks WHERE id = ?2 ON CONFLICT DO NOTHING";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MatrixTask {
    pub id: String,
    pub label: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MatrixRow {
    pub profile_id: String,
    pub name: String,
    /// The tasks it has done, in the order of the checklist.
    pub done: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MatrixWallet {
    pub id: String,
    pub profile_id: String,
    pub chain_key: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct ProjectMatrix {
    pub tasks: Vec<MatrixTask>,
    pub rows: Vec<MatrixRow>,
    pub wallets: Vec<MatrixWallet>,
}

fn pairs(
    conn: &rusqlite::Connection,
    sql: &str,
    project: Option<&str>,
) -> Result<Vec<(String, String)>, DbError> {
    let mut query = conn.prepare(sql)?;
    let read = |r: &rusqlite::Row<'_>| Ok((r.get(0)?, r.get(1)?));
    let rows = match project {
        Some(id) => query
            .query_map([id], read)?
            .collect::<Result<Vec<_>, _>>()?,
        None => query.query_map([], read)?.collect::<Result<Vec<_>, _>>()?,
    };
    Ok(rows)
}

fn wallets(conn: &rusqlite::Connection, project: &str) -> Result<Vec<MatrixWallet>, DbError> {
    let mut query = conn.prepare(WALLETS)?;
    let rows = query.query_map([project], |r| {
        Ok(MatrixWallet {
            id: r.get(0)?,
            profile_id: r.get(1)?,
            chain_key: r.get(2)?,
        })
    })?;
    Ok(rows.collect::<Result<Vec<_>, _>>()?)
}

#[derive(Debug, Clone)]
pub struct ProjectMarks(Database);

impl ProjectMarks {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    pub fn matrix(&self, project: &str) -> Result<ProjectMatrix, DbError> {
        let (tasks, profiles, done, wallets) = self.0.with(|conn| {
            Ok((
                pairs(conn, TASKS, Some(project))?,
                pairs(conn, PROFILES, None)?,
                pairs(conn, DONE, Some(project))?,
                wallets(conn, project)?,
            ))
        })?;
        let mut by_profile: HashMap<String, Vec<String>> = HashMap::new();
        for (profile, task) in done {
            by_profile.entry(profile).or_default().push(task);
        }
        let mut rows: Vec<MatrixRow> = profiles
            .into_iter()
            .map(|(profile_id, name)| {
                let marked = by_profile.get(&profile_id);
                let done = tasks
                    .iter()
                    .filter(|(id, _)| marked.is_some_and(|m| m.contains(id)))
                    .map(|(id, _)| id.clone())
                    .collect();
                MatrixRow {
                    profile_id,
                    name,
                    done,
                }
            })
            .collect();
        // Stable: the order by name stays inside each group.
        rows.sort_by_key(|row| row.done.len() == tasks.len());
        Ok(ProjectMatrix {
            tasks: tasks
                .into_iter()
                .map(|(id, label)| MatrixTask { id, label })
                .collect(),
            rows,
            wallets,
        })
    }

    /// Marks the task done for the profile (and its wallet, when named); `false` when that mark already exists.
    /// An unknown task is `NotFound`; an unknown profile or wallet is refused by the foreign keys.
    pub fn mark(
        &self,
        task: &str,
        profile: &str,
        wallet: Option<&str>,
        now: &str,
    ) -> Result<bool, DbError> {
        self.0.with(|conn| {
            let known: bool = conn.query_row(
                "SELECT EXISTS (SELECT 1 FROM project_tasks WHERE id = ?1)",
                [task],
                |r| r.get(0),
            )?;
            if !known {
                return Err(DbError::NotFound);
            }
            let added = conn.execute(MARK, (new_id(), task, profile, wallet, now))?;
            Ok(added > 0)
        })
    }

    /// The profile of a wallet: `None` when the wallet does not exist, `Some(None)` for a pool wallet.
    pub fn owner_of(&self, wallet: &str) -> Result<Option<Option<String>>, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare("SELECT profile_id FROM wallets WHERE id = ?1")?;
            let mut rows = query.query_map([wallet], |r| r.get::<_, Option<String>>(0))?;
            Ok(rows.next().transpose()?)
        })
    }
}
