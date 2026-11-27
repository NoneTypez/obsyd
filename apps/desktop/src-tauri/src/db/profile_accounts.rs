//! Accounts of a profile (P04, ADR 0071): a service, a login and the id of the vault record that holds the password
//! or token. The secret never reaches this table; the vault writes and deletes the record.

use super::error::DbError;
use super::handle::Database;
use super::ids::new_id;
use crate::vault::SecretId;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewAccount {
    pub profile_id: String,
    /// `twitter`, `discord`, `telegram`, `github`, `email`, `phone` or `other` (the schema checks it).
    pub kind: String,
    pub login: String,
    pub secret_id: Option<SecretId>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Account {
    pub id: String,
    pub profile_id: String,
    pub kind: String,
    pub login: String,
    pub secret_id: Option<SecretId>,
}

#[derive(Debug, Clone)]
pub struct ProfileAccounts(Database);

fn changed(count: usize) -> Result<(), DbError> {
    if count == 0 {
        Err(DbError::NotFound)
    } else {
        Ok(())
    }
}

impl ProfileAccounts {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    /// A new account; the same login of a service twice in a profile is `Violation::AccountTaken`.
    pub fn add(&self, account: NewAccount) -> Result<String, DbError> {
        let id = new_id();
        self.0.with(|conn| {
            conn.execute(
                "INSERT INTO profile_accounts (id, profile_id, kind, login, secret_id) VALUES (?1, ?2, ?3, ?4, ?5)",
                (
                    &id,
                    &account.profile_id,
                    &account.kind,
                    &account.login,
                    account.secret_id.map(|s| s.0),
                ),
            )?;
            Ok(())
        })?;
        Ok(id)
    }

    pub fn get(&self, id: &str) -> Result<Account, DbError> {
        self.0.with(|conn| {
            Ok(conn.query_row(
                "SELECT id, profile_id, kind, login, secret_id FROM profile_accounts WHERE id = ?1",
                [id],
                |row| {
                    Ok(Account {
                        id: row.get(0)?,
                        profile_id: row.get(1)?,
                        kind: row.get(2)?,
                        login: row.get(3)?,
                        secret_id: row.get::<_, Option<u32>>(4)?.map(SecretId),
                    })
                },
            )?)
        })
    }

    /// The accounts of one service of a profile, in the order they were added (PL07: the token of a plugin's request).
    pub fn of_service(&self, profile_id: &str, kind: &str) -> Result<Vec<Account>, DbError> {
        self.0.with(|conn| {
            let mut statement = conn.prepare(
                "SELECT id, profile_id, kind, login, secret_id FROM profile_accounts \
                 WHERE profile_id = ?1 AND kind = ?2 ORDER BY rowid",
            )?;
            let rows = statement.query_map([profile_id, kind], |row| {
                Ok(Account {
                    id: row.get(0)?,
                    profile_id: row.get(1)?,
                    kind: row.get(2)?,
                    login: row.get(3)?,
                    secret_id: row.get::<_, Option<u32>>(4)?.map(SecretId),
                })
            })?;
            Ok(rows.collect::<Result<Vec<_>, _>>()?)
        })
    }

    /// A new service and login; the record stays.
    pub fn update(&self, id: &str, kind: &str, login: &str) -> Result<(), DbError> {
        changed(self.0.with(|conn| {
            Ok(conn.execute(
                "UPDATE profile_accounts SET kind = ?2, login = ?3 WHERE id = ?1",
                (id, kind, login),
            )?)
        })?)
    }

    /// Points the account at another record (or none); the old record is then free for the vault to delete.
    pub fn set_secret(&self, id: &str, secret_id: Option<SecretId>) -> Result<(), DbError> {
        changed(self.0.with(|conn| {
            Ok(conn.execute(
                "UPDATE profile_accounts SET secret_id = ?2 WHERE id = ?1",
                (id, secret_id.map(|s| s.0)),
            )?)
        })?)
    }

    /// Removes the row; its record (`RESTRICT`) is deleted by the vault afterwards.
    pub fn delete(&self, id: &str) -> Result<(), DbError> {
        changed(
            self.0.with(|conn| {
                Ok(conn.execute("DELETE FROM profile_accounts WHERE id = ?1", [id])?)
            })?,
        )
    }
}
