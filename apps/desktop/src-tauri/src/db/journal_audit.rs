//! The audit tab of the journal (L01, ADR 0094). A record of `activity_log` holds ids and counts only; the window
//! shows the names those ids stand for today, read here. The caller names the kinds (`category/action`) it shows.

use rusqlite::{OptionalExtension, named_params};

use super::{DbError, Journal};

/// One record with its place.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AuditEntry {
    pub seq: i64,
    pub ts: String,
    pub category: String,
    pub action: String,
    pub details: String,
}

/// What a wallet is called: its profile, its label, its (public) address and its network key.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WalletName {
    pub profile: Option<String>,
    pub label: String,
    pub address: String,
    pub chain: String,
}

/// What an account of a profile is called: the profile and the service.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AccountName {
    pub profile: String,
    pub kind: String,
}

const KINDS: &str =
    "FROM activity_log WHERE category || '/' || action IN (SELECT value FROM json_each(:kinds))";

fn kinds_json(kinds: &[&str]) -> String {
    serde_json::to_string(kinds).unwrap_or_else(|_| "[]".to_owned())
}

impl Journal {
    /// Up to `limit` records of `kinds` written before the place `before` (or the newest), newest first.
    pub fn audit(
        &self,
        kinds: &[&str],
        before: Option<i64>,
        limit: u32,
    ) -> Result<Vec<AuditEntry>, DbError> {
        let sql = format!(
            "SELECT rowid, ts, category, action, details {KINDS} AND rowid < :before \
             ORDER BY rowid DESC LIMIT :limit"
        );
        let kinds = kinds_json(kinds);
        self.database().with(|conn| {
            let mut query = conn.prepare(&sql)?;
            let params = named_params! {
                ":kinds": kinds, ":before": before.unwrap_or(i64::MAX), ":limit": i64::from(limit),
            };
            let rows = query.query_map(params, |row| {
                Ok(AuditEntry {
                    seq: row.get(0)?,
                    ts: row.get(1)?,
                    category: row.get(2)?,
                    action: row.get(3)?,
                    details: row.get(4)?,
                })
            })?;
            Ok(rows.collect::<Result<Vec<_>, _>>()?)
        })
    }

    /// How many records of `kinds` there are.
    pub fn audit_count(&self, kinds: &[&str]) -> Result<u32, DbError> {
        let sql = format!("SELECT count(*) {KINDS}");
        let kinds = kinds_json(kinds);
        let count: i64 = self.database().with(|conn| {
            Ok(conn.query_row(&sql, named_params! { ":kinds": kinds }, |row| row.get(0))?)
        })?;
        Ok(u32::try_from(count).unwrap_or(u32::MAX))
    }

    /// The names of a wallet; none for a deleted one.
    pub fn wallet_name(&self, id: &str) -> Result<Option<WalletName>, DbError> {
        self.database().with(|conn| {
            Ok(conn
                .query_row(
                    "SELECT p.label, w.label, w.address, w.chain_key FROM wallets w \
                     LEFT JOIN profiles p ON p.id = w.profile_id WHERE w.id = ?1",
                    [id],
                    |row| {
                        Ok(WalletName {
                            profile: row.get(0)?,
                            label: row.get(1)?,
                            address: row.get(2)?,
                            chain: row.get(3)?,
                        })
                    },
                )
                .optional()?)
        })
    }

    /// The profile and service of an account; none for a deleted one.
    pub fn account_name(&self, id: &str) -> Result<Option<AccountName>, DbError> {
        self.database().with(|conn| {
            Ok(conn
                .query_row(
                    "SELECT p.label, a.kind FROM profile_accounts a JOIN profiles p ON p.id = a.profile_id \
                     WHERE a.id = ?1",
                    [id],
                    |row| {
                        Ok(AccountName {
                            profile: row.get(0)?,
                            kind: row.get(1)?,
                        })
                    },
                )
                .optional()?)
        })
    }

    /// The label of an exchange account; none for a removed one.
    pub fn exchange_label(&self, id: &str) -> Result<Option<String>, DbError> {
        self.database().with(|conn| {
            Ok(conn
                .query_row(
                    "SELECT label FROM exchange_accounts WHERE id = ?1",
                    [id],
                    |row| row.get(0),
                )
                .optional()?)
        })
    }
}
