//! Profile groups and profiles ([[0009]]). Their wallets, proxies and accounts have their own repositories.

use rusqlite::OptionalExtension;

use super::error::DbError;
use super::handle::Database;
use super::ids::new_id;
use crate::vault::{SecretId, SecretKind};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewProfile {
    pub label: String,
    pub group_id: Option<String>,
    pub proxy_id: Option<String>,
    pub notes: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Profile {
    pub id: String,
    pub label: String,
    pub group_id: Option<String>,
    pub proxy_id: Option<String>,
    pub notes: String,
}

/// A profile group: a name the person gives to a set of profiles.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProfileGroup {
    pub id: String,
    pub name: String,
}

/// What goes with a profile when it is deleted (P02): its wallets move to the pool; its accounts, and the secret of
/// each, are deleted. An account's secret is a password (`AccountPassword`) or a token (any other kind).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct DeletionCounts {
    pub wallets: u32,
    pub accounts: u32,
    pub passwords: u32,
    pub tokens: u32,
}

#[derive(Debug, Clone)]
pub struct Profiles(Database);

const COLUMNS: &str = "id, label, group_id, proxy_id, notes";

fn read(row: &rusqlite::Row<'_>) -> rusqlite::Result<Profile> {
    Ok(Profile {
        id: row.get(0)?,
        label: row.get(1)?,
        group_id: row.get(2)?,
        proxy_id: row.get(3)?,
        notes: row.get(4)?,
    })
}

impl Profiles {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    pub fn create_group(&self, name: &str) -> Result<String, DbError> {
        let id = new_id();
        self.0.with(|conn| {
            conn.execute(
                "INSERT INTO profile_groups (id, name) VALUES (?1, ?2)",
                [id.as_str(), name],
            )?;
            Ok(())
        })?;
        Ok(id)
    }

    /// Every group in the order it was made.
    pub fn groups(&self) -> Result<Vec<ProfileGroup>, DbError> {
        self.0.with(|conn| {
            let mut query =
                conn.prepare("SELECT id, name FROM profile_groups ORDER BY created_at, rowid")?;
            let rows = query.query_map([], |row| {
                Ok(ProfileGroup {
                    id: row.get(0)?,
                    name: row.get(1)?,
                })
            })?;
            Ok(rows.collect::<Result<_, _>>()?)
        })
    }

    pub fn rename_group(&self, id: &str, name: &str) -> Result<(), DbError> {
        let changed = self.0.with(|conn| {
            Ok(conn.execute(
                "UPDATE profile_groups SET name = ?2 WHERE id = ?1",
                [id, name],
            )?)
        })?;
        if changed == 0 {
            Err(DbError::NotFound)
        } else {
            Ok(())
        }
    }

    /// The profiles of the group stay; they are left without a group (`ON DELETE SET NULL`).
    pub fn delete_group(&self, id: &str) -> Result<(), DbError> {
        let removed = self
            .0
            .with(|conn| Ok(conn.execute("DELETE FROM profile_groups WHERE id = ?1", [id])?))?;
        if removed == 0 {
            Err(DbError::NotFound)
        } else {
            Ok(())
        }
    }

    pub fn create(&self, profile: NewProfile) -> Result<String, DbError> {
        let id = new_id();
        self.0.with(|conn| {
            conn.execute(
                "INSERT INTO profiles (id, label, group_id, proxy_id, notes) VALUES (?1, ?2, ?3, ?4, ?5)",
                (&id, &profile.label, &profile.group_id, &profile.proxy_id, &profile.notes),
            )?;
            Ok(())
        })?;
        Ok(id)
    }

    pub fn get(&self, id: &str) -> Result<Profile, DbError> {
        self.0.with(|conn| {
            Ok(conn.query_row(
                &format!("SELECT {COLUMNS} FROM profiles WHERE id = ?1"),
                [id],
                read,
            )?)
        })
    }

    pub fn list(&self) -> Result<Vec<Profile>, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare(&format!(
                "SELECT {COLUMNS} FROM profiles ORDER BY created_at, rowid"
            ))?;
            Ok(query.query_map([], read)?.collect::<Result<_, _>>()?)
        })
    }

    /// Wallets of the profile stay (they become pool wallets), see the schema.
    pub fn delete(&self, id: &str) -> Result<(), DbError> {
        let removed = self
            .0
            .with(|conn| Ok(conn.execute("DELETE FROM profiles WHERE id = ?1", [id])?))?;
        if removed == 0 {
            Err(DbError::NotFound)
        } else {
            Ok(())
        }
    }

    pub fn group_exists(&self, id: &str) -> Result<bool, DbError> {
        self.0.with(|conn| {
            Ok(conn
                .query_row("SELECT 1 FROM profile_groups WHERE id = ?1", [id], |_| {
                    Ok(())
                })
                .optional()?
                .is_some())
        })
    }

    /// Puts the profile into a group, or into none.
    pub fn set_group(&self, id: &str, group_id: Option<&str>) -> Result<(), DbError> {
        let changed = self.0.with(|conn| {
            Ok(conn.execute(
                "UPDATE profiles SET group_id = ?2 WHERE id = ?1",
                (id, group_id),
            )?)
        })?;
        if changed == 0 {
            Err(DbError::NotFound)
        } else {
            Ok(())
        }
    }

    /// «Edit profile» (P04): name, group and notes at once; `NotFound` for an unknown profile.
    pub fn update(
        &self,
        id: &str,
        label: &str,
        group_id: Option<&str>,
        notes: &str,
    ) -> Result<(), DbError> {
        let changed = self.0.with(|conn| {
            Ok(conn.execute(
                "UPDATE profiles SET label = ?2, group_id = ?3, notes = ?4 WHERE id = ?1",
                (id, label, group_id, notes),
            )?)
        })?;
        if changed == 0 {
            Err(DbError::NotFound)
        } else {
            Ok(())
        }
    }

    /// Replaces the notes of the profile (P03); `NotFound` for an unknown one.
    pub fn set_notes(&self, id: &str, notes: &str) -> Result<(), DbError> {
        let changed = self.0.with(|conn| {
            Ok(conn.execute("UPDATE profiles SET notes = ?2 WHERE id = ?1", (id, notes))?)
        })?;
        if changed == 0 {
            Err(DbError::NotFound)
        } else {
            Ok(())
        }
    }

    /// What a deletion of the profile would take or move; an unknown profile counts nothing.
    pub fn deletion_counts(&self, id: &str) -> Result<DeletionCounts, DbError> {
        let password = SecretKind::AccountPassword.code();
        self.0.with(|conn| {
            Ok(conn.query_row(
                "SELECT (SELECT count(*) FROM wallets WHERE profile_id = ?1), \
                        (SELECT count(*) FROM profile_accounts WHERE profile_id = ?1), \
                        (SELECT count(*) FROM profile_accounts a JOIN secrets s ON s.id = a.secret_id \
                         WHERE a.profile_id = ?1 AND s.kind = ?2), \
                        (SELECT count(*) FROM profile_accounts a JOIN secrets s ON s.id = a.secret_id \
                         WHERE a.profile_id = ?1 AND s.kind <> ?2)",
                (id, password),
                |row| {
                    Ok(DeletionCounts {
                        wallets: row.get(0)?,
                        accounts: row.get(1)?,
                        passwords: row.get(2)?,
                        tokens: row.get(3)?,
                    })
                },
            )?)
        })
    }

    /// The records of the profile's accounts, which the vault deletes after the profile row (they are `RESTRICT`).
    pub fn account_secrets(&self, id: &str) -> Result<Vec<SecretId>, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare(
                "SELECT secret_id FROM profile_accounts WHERE profile_id = ?1 AND secret_id IS NOT NULL \
                 ORDER BY rowid",
            )?;
            let rows = query.query_map([id], |row| Ok(SecretId(row.get(0)?)))?;
            Ok(rows.collect::<Result<_, _>>()?)
        })
    }
}
