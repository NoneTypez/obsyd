//! Installed plugins (PL02, ADR 0082): one row per id of a manifest (`key`). A fresh install is off (ADR 0020);
//! installing the same id again updates that row — version, code hash and manifest — and keeps the person's switch;
//! the same code again changes nothing. The files live in the folder of plugins, written by the sidecar.

use rusqlite::{OptionalExtension, Row, params};

use super::plugin_page::USED_PROJECTS;
use super::{Database, DbError, new_id};

/// A plugin as it is stored.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InstalledPlugin {
    pub id: String,
    pub key: String,
    pub name: String,
    pub version: String,
    pub code_hash: String,
    pub enabled: bool,
    /// The manifest of the current version, as JSON.
    pub manifest: String,
    pub created_at: String,
    pub updated_at: Option<String>,
    /// When an exchange adapter last passed a key check (E09).
    pub tested_at: Option<String>,
}

/// A plugin of the window's list (PL04): the row and the number of projects that use it (by a task or a run, PL05).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PluginSummary {
    pub plugin: InstalledPlugin,
    pub used_in: u32,
}

/// What an install writes.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PluginInstall {
    pub key: String,
    pub name: String,
    pub version: String,
    pub code_hash: String,
    pub manifest: String,
}

/// What an install did to the row.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum InstallKind {
    New,
    /// The same id with other code: the version it replaced.
    Updated {
        previous_hash: String,
    },
    /// The same code again.
    Same,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Installed {
    pub id: String,
    pub kind: InstallKind,
}

const COLUMNS: &str =
    "id, key, name, version, code_hash, enabled, manifest, created_at, updated_at, tested_at";

fn plugin(row: &Row<'_>) -> rusqlite::Result<InstalledPlugin> {
    Ok(InstalledPlugin {
        id: row.get(0)?,
        key: row.get(1)?,
        name: row.get(2)?,
        version: row.get(3)?,
        code_hash: row.get(4)?,
        enabled: row.get(5)?,
        manifest: row.get(6)?,
        created_at: row.get(7)?,
        updated_at: row.get(8)?,
        tested_at: row.get(9)?,
    })
}

#[derive(Clone)]
pub struct Plugins(pub(super) Database);

impl Plugins {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    /// Every plugin, by name.
    pub fn list(&self) -> Result<Vec<InstalledPlugin>, DbError> {
        self.0.with(|conn| {
            let sql = format!("SELECT {COLUMNS} FROM plugins ORDER BY name, key");
            let mut query = conn.prepare(&sql)?;
            let rows = query.query_map([], plugin)?;
            Ok(rows.collect::<Result<Vec<_>, _>>()?)
        })
    }

    pub fn get(&self, id: &str) -> Result<InstalledPlugin, DbError> {
        self.0.with(|conn| {
            let sql = format!("SELECT {COLUMNS} FROM plugins WHERE id = ?1");
            Ok(conn.query_row(&sql, [id], plugin)?)
        })
    }

    pub fn by_key(&self, key: &str) -> Result<Option<InstalledPlugin>, DbError> {
        self.0.with(|conn| {
            let sql = format!("SELECT {COLUMNS} FROM plugins WHERE key = ?1");
            Ok(conn.query_row(&sql, [key], plugin).optional()?)
        })
    }

    /// Writes an install: a new row (off), the update of the row with that id, or nothing for the same code.
    pub fn install(&self, install: &PluginInstall) -> Result<Installed, DbError> {
        let Some(found) = self.by_key(&install.key)? else {
            let id = new_id();
            self.0.with(|conn| {
                conn.execute(
                    "INSERT INTO plugins (id, key, name, version, code_hash, manifest) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                    params![id, install.key, install.name, install.version, install.code_hash, install.manifest],
                )?;
                Ok(())
            })?;
            return Ok(Installed {
                id,
                kind: InstallKind::New,
            });
        };
        if found.code_hash == install.code_hash {
            return Ok(Installed {
                id: found.id,
                kind: InstallKind::Same,
            });
        }
        self.0.with(|conn| {
            conn.execute(
                "UPDATE plugins SET name = ?2, version = ?3, code_hash = ?4, manifest = ?5, tested_at = NULL, \
                 updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?1",
                params![
                    found.id,
                    install.name,
                    install.version,
                    install.code_hash,
                    install.manifest
                ],
            )?;
            Ok(())
        })?;
        let previous_hash = found.code_hash;
        Ok(Installed {
            id: found.id,
            kind: InstallKind::Updated { previous_hash },
        })
    }

    /// Notes that the adapter of `key` passed a key check now (E09).
    pub fn mark_tested(&self, key: &str) -> Result<(), DbError> {
        self.0.with(|conn| {
            conn.execute(
                "UPDATE plugins SET tested_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE key = ?1",
                [key],
            )?;
            Ok(())
        })
    }

    /// Turns a plugin on or off; `NotFound` for an unknown one.
    pub fn set_enabled(&self, id: &str, enabled: bool) -> Result<(), DbError> {
        let changed = self.0.with(|conn| {
            Ok(conn.execute(
                "UPDATE plugins SET enabled = ?2 WHERE id = ?1",
                params![id, enabled],
            )?)
        })?;
        if changed == 0 {
            return Err(DbError::NotFound);
        }
        Ok(())
    }

    /// Every plugin, by name, with the projects that use it: by a task or by a run of it (PL04, PL05).
    pub fn overview(&self) -> Result<Vec<PluginSummary>, DbError> {
        let plugins = self.list()?;
        self.0.with(|conn| {
            let sql = format!("SELECT count(*) FROM ({USED_PROJECTS})");
            let mut query = conn.prepare(&sql)?;
            let mut rows = Vec::with_capacity(plugins.len());
            for plugin in plugins {
                let used_in = query.query_row([&plugin.id], |row| row.get(0))?;
                rows.push(PluginSummary { plugin, used_in });
            }
            Ok(rows)
        })
    }

    /// Whether a run that is going or paused is a run of this plugin: such a plugin is not removed.
    pub fn held_by_run(&self, id: &str) -> Result<bool, DbError> {
        self.0.with(|conn| {
            Ok(conn.query_row(
                "SELECT EXISTS (SELECT 1 FROM runs WHERE plugin_id = ?1 AND status IN ('running', 'paused'))",
                [id],
                |row| row.get(0),
            )?)
        })
    }

    /// Removes the row; its tasks and past runs stay without a plugin (`ON DELETE SET NULL`). Returns the tasks
    /// that lost it; `NotFound` for an unknown plugin.
    pub fn remove(&self, id: &str) -> Result<u32, DbError> {
        self.0.with(|conn| {
            let tasks: u32 = conn.query_row(
                "SELECT count(*) FROM project_tasks WHERE plugin_id = ?1",
                [id],
                |row| row.get(0),
            )?;
            let removed = conn.execute("DELETE FROM plugins WHERE id = ?1", [id])?;
            if removed == 0 {
                return Err(DbError::NotFound);
            }
            Ok(tasks)
        })
    }
}
