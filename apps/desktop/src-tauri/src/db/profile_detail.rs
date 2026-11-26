//! The page of one profile (P03): its wallets with the exact sum of their valued balances (no rounding; the screen
//! rounds), its accounts and its proxy with only whether a secret is stored (never a secret or the id of its vault
//! record), every project with the tasks this profile finished (there is no table of the projects a profile takes
//! part in yet, ADR 0009, as in the list of P01) and its notes.

use rusqlite::{Connection, OptionalExtension};

use super::decimal::DecimalSum;
use super::error::DbError;
use super::handle::Database;
use super::proxies::{ProxyCheck, check_at};
use super::valuation::Usd;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProfileWallet {
    pub chain_key: String,
    pub address: String,
    /// `None` when no balance of the wallet is valued yet.
    pub usd: Option<Usd>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProfileAccount {
    pub id: String,
    /// The stored kind (`twitter`, `discord`… `other`).
    pub kind: String,
    pub login: String,
    /// A password or token of the account is in the vault.
    pub stored: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProfileProxy {
    pub id: String,
    pub scheme: String,
    pub host: String,
    pub port: u16,
    pub login: Option<String>,
    pub stored: bool,
    /// The last check; `None` before the first (P05).
    pub check: Option<ProxyCheck>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProfileProject {
    pub id: String,
    pub name: String,
    /// Free text of the projects module (`new`, `active`, `claim`…).
    pub status: String,
    /// Tasks of the project this profile finished, each once whatever the wallet.
    pub done: u32,
    pub total: u32,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProfilePageData {
    pub label: String,
    /// In the order they were made.
    pub wallets: Vec<ProfileWallet>,
    pub accounts: Vec<ProfileAccount>,
    pub proxy: Option<ProfileProxy>,
    /// In the order they were made.
    pub projects: Vec<ProfileProject>,
    pub notes: String,
}

#[derive(Debug, Clone)]
pub struct ProfileDetail(Database);

/// The label, the proxy id and the notes; `NotFound` for an unknown profile.
fn head(conn: &Connection, id: &str) -> Result<(String, Option<String>, String), DbError> {
    conn.query_row(
        "SELECT label, proxy_id, notes FROM profiles WHERE id = ?1",
        [id],
        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
    )
    .optional()?
    .ok_or(DbError::NotFound)
}

fn value(conn: &Connection, wallet_id: &str) -> Result<Option<Usd>, DbError> {
    let mut query = conn.prepare(
        "SELECT usd_raw, usd_decimals FROM balances WHERE wallet_id = ?1 AND usd_raw IS NOT NULL",
    )?;
    let rows = query.query_map([wallet_id], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, u32>(1)?))
    })?;
    let mut sum = DecimalSum::default();
    for row in rows {
        let (raw, decimals) = row?;
        sum.add(&raw, decimals).ok_or(DbError::Corrupt)?;
    }
    Ok(sum.raw().map(|(raw, decimals)| Usd { raw, decimals }))
}

fn wallets(conn: &Connection, id: &str) -> Result<Vec<ProfileWallet>, DbError> {
    let mut query = conn.prepare(
        "SELECT id, chain_key, address FROM wallets WHERE profile_id = ?1 ORDER BY created_at, rowid",
    )?;
    let rows: Vec<(String, String, String)> = query
        .query_map([id], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?
        .collect::<Result<_, _>>()?;
    rows.into_iter()
        .map(|(wallet, chain_key, address)| {
            Ok(ProfileWallet {
                usd: value(conn, &wallet)?,
                chain_key,
                address,
            })
        })
        .collect()
}

fn accounts(conn: &Connection, id: &str) -> Result<Vec<ProfileAccount>, DbError> {
    let mut query = conn.prepare(
        "SELECT id, kind, login, secret_id IS NOT NULL FROM profile_accounts \
         WHERE profile_id = ?1 ORDER BY created_at, rowid",
    )?;
    Ok(query
        .query_map([id], |row| {
            Ok(ProfileAccount {
                id: row.get(0)?,
                kind: row.get(1)?,
                login: row.get(2)?,
                stored: row.get(3)?,
            })
        })?
        .collect::<Result<_, _>>()?)
}

fn proxy(conn: &Connection, proxy_id: Option<&str>) -> Result<Option<ProfileProxy>, DbError> {
    let Some(proxy_id) = proxy_id else {
        return Ok(None);
    };
    Ok(conn
        .query_row(
            "SELECT id, scheme, host, port, login, secret_id IS NOT NULL, check_state, reply_ms \
             FROM proxies WHERE id = ?1",
            [proxy_id],
            |row| {
                Ok(ProfileProxy {
                    id: row.get(0)?,
                    scheme: row.get(1)?,
                    host: row.get(2)?,
                    port: row.get(3)?,
                    login: row.get(4)?,
                    stored: row.get(5)?,
                    check: check_at(row, 6)?,
                })
            },
        )
        .optional()?)
}

fn projects(conn: &Connection, id: &str) -> Result<Vec<ProfileProject>, DbError> {
    let mut query = conn.prepare(
        "SELECT p.id, p.name, p.status, \
         (SELECT COUNT(DISTINCT task_id) FROM task_completions WHERE project_id = p.id AND profile_id = ?1), \
         (SELECT COUNT(*) FROM project_tasks WHERE project_id = p.id) \
         FROM projects p ORDER BY p.created_at, p.rowid",
    )?;
    Ok(query
        .query_map([id], |row| {
            Ok(ProfileProject {
                id: row.get(0)?,
                name: row.get(1)?,
                status: row.get(2)?,
                done: row.get(3)?,
                total: row.get(4)?,
            })
        })?
        .collect::<Result<_, _>>()?)
}

impl ProfileDetail {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    /// Everything the page of the profile shows, read at once.
    pub fn read(&self, id: &str) -> Result<ProfilePageData, DbError> {
        self.0.with(|conn| {
            let (label, proxy_id, notes) = head(conn, id)?;
            Ok(ProfilePageData {
                label,
                wallets: wallets(conn, id)?,
                accounts: accounts(conn, id)?,
                proxy: proxy(conn, proxy_id.as_deref())?,
                projects: projects(conn, id)?,
                notes,
            })
        })
    }
}
