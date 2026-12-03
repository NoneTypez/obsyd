//! `app_settings` (non-secret key/value pairs) and `activity_log` (the audit of sensitive actions).
//! Neither may hold a secret, a key or an address list: callers pass labels and counts only.

use super::error::DbError;
use super::handle::Database;
use super::ids::new_id;

#[derive(Debug, Clone)]
pub struct Settings(Database);

impl Settings {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    pub fn get(&self, key: &str) -> Result<Option<String>, DbError> {
        self.0.with(|conn| {
            match conn.query_row(
                "SELECT value FROM app_settings WHERE key = ?1",
                [key],
                |row| row.get(0),
            ) {
                Ok(value) => Ok(Some(value)),
                Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
                Err(error) => Err(error.into()),
            }
        })
    }

    pub fn set(&self, key: &str, value: &str) -> Result<(), DbError> {
        self.0.with(|conn| {
            conn.execute(
                "INSERT INTO app_settings (key, value) VALUES (?1, ?2) \
                 ON CONFLICT (key) DO UPDATE SET value = excluded.value, \
                     updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')",
                [key, value],
            )?;
            Ok(())
        })
    }

    /// Forgets a setting: a later `get` reads `None` (a reset to the default). Nothing stored is not an error.
    pub fn remove(&self, key: &str) -> Result<(), DbError> {
        self.0.with(|conn| {
            conn.execute("DELETE FROM app_settings WHERE key = ?1", [key])?;
            Ok(())
        })
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ActivityEntry {
    pub id: String,
    pub ts: String,
    pub category: String,
    pub action: String,
    pub details: String,
}

#[derive(Debug, Clone)]
pub struct ActivityLog(Database);

impl ActivityLog {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    pub fn append(&self, category: &str, action: &str, details: &str) -> Result<String, DbError> {
        let id = new_id();
        self.0.with(|conn| {
            conn.execute(
                "INSERT INTO activity_log (id, category, action, details) VALUES (?1, ?2, ?3, ?4)",
                [id.as_str(), category, action, details],
            )?;
            Ok(())
        })?;
        Ok(id)
    }

    /// The newest entries first; entries of the same millisecond keep their insertion order, reversed.
    pub fn recent(&self, limit: u32) -> Result<Vec<ActivityEntry>, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare(
                "SELECT id, ts, category, action, details FROM activity_log \
                 ORDER BY ts DESC, rowid DESC LIMIT ?1",
            )?;
            let rows = query.query_map([limit], |row| {
                Ok(ActivityEntry {
                    id: row.get(0)?,
                    ts: row.get(1)?,
                    category: row.get(2)?,
                    action: row.get(3)?,
                    details: row.get(4)?,
                })
            })?;
            Ok(rows.collect::<Result<_, _>>()?)
        })
    }
}
