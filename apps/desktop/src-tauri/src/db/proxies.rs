//! The proxies of the vault (P05, ADR 0072): one shared list. A row holds the scheme, host, port, login, the id of
//! the vault record with the password (never the password) and the result of its last check, which only the core
//! writes. A profile points at one proxy or none; S03 edits and deletes a proxy
//! (ADR 0099): deleting it leaves its profiles without one (`ON DELETE SET NULL`).

use rusqlite::{Connection, OptionalExtension, Row};

use super::error::DbError;
use super::handle::Database;
use super::ids::new_id;
use crate::vault::SecretId;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewProxy {
    /// `socks5`, `http` or `https`; the core checks it before it gets here.
    pub scheme: String,
    pub host: String,
    pub port: u16,
    pub login: Option<String>,
    pub secret_id: Option<SecretId>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Proxy {
    pub id: String,
    pub scheme: String,
    pub host: String,
    pub port: u16,
    pub login: Option<String>,
    pub secret_id: Option<SecretId>,
}

/// The last check: it worked (with its reply time) or it did not.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ProxyCheck {
    pub ok: bool,
    pub reply_ms: Option<u32>,
}

/// A proxy of the list: no login, no record; the last check and how many profiles use it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProxySummary {
    pub id: String,
    pub scheme: String,
    pub host: String,
    pub port: u16,
    /// `None`: never checked.
    pub check: Option<ProxyCheck>,
    pub profiles: u32,
}

/// The check of columns `check_state` and `reply_ms` at `at` and `at + 1`.
pub(super) fn check_at(row: &Row<'_>, at: usize) -> rusqlite::Result<Option<ProxyCheck>> {
    let state: Option<String> = row.get(at)?;
    let reply_ms: Option<u32> = row.get(at + 1)?;
    Ok(state.map(|state| ProxyCheck {
        ok: state == "ok",
        reply_ms,
    }))
}

fn changed(count: usize) -> Result<(), DbError> {
    if count == 0 {
        Err(DbError::NotFound)
    } else {
        Ok(())
    }
}

fn read_proxy(row: &Row<'_>) -> rusqlite::Result<Proxy> {
    Ok(Proxy {
        id: row.get(0)?,
        scheme: row.get(1)?,
        host: row.get(2)?,
        port: row.get(3)?,
        login: row.get(4)?,
        secret_id: row.get::<_, Option<u32>>(5)?.map(SecretId),
    })
}

fn summaries(conn: &Connection) -> Result<Vec<ProxySummary>, DbError> {
    let mut query = conn.prepare(
        "SELECT x.id, x.scheme, x.host, x.port, x.check_state, x.reply_ms, \
         (SELECT COUNT(*) FROM profiles p WHERE p.proxy_id = x.id) \
         FROM proxies x ORDER BY x.created_at, x.rowid",
    )?;
    Ok(query
        .query_map([], |row| {
            Ok(ProxySummary {
                id: row.get(0)?,
                scheme: row.get(1)?,
                host: row.get(2)?,
                port: row.get(3)?,
                check: check_at(row, 4)?,
                profiles: row.get(6)?,
            })
        })?
        .collect::<Result<_, _>>()?)
}

/// What a deletion took: the password record to drop next (`secret_id` is `RESTRICT`) and how many profiles lost it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DeletedProxy {
    pub secret_id: Option<SecretId>,
    pub profiles: u32,
}

#[derive(Debug, Clone)]
pub struct Proxies(Database);

impl Proxies {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    /// A new proxy, not checked yet; returns its id.
    pub fn add(&self, proxy: NewProxy) -> Result<String, DbError> {
        let id = new_id();
        self.0.with(|conn| {
            conn.execute(
                "INSERT INTO proxies (id, scheme, host, port, login, secret_id) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                (
                    &id,
                    &proxy.scheme,
                    &proxy.host,
                    proxy.port,
                    &proxy.login,
                    proxy.secret_id.map(|s| s.0),
                ),
            )?;
            Ok(())
        })?;
        Ok(id)
    }

    pub fn get(&self, id: &str) -> Result<Proxy, DbError> {
        self.0.with(|conn| {
            conn.query_row(
                "SELECT id, scheme, host, port, login, secret_id FROM proxies WHERE id = ?1",
                [id],
                read_proxy,
            )
            .optional()?
            .ok_or(DbError::NotFound)
        })
    }

    /// Every proxy in the order they were added.
    pub fn list(&self) -> Result<Vec<ProxySummary>, DbError> {
        self.0.with(|conn| summaries(conn))
    }

    /// The result of a check: `Some(ms)` it worked, `None` it did not.
    pub fn record_check(&self, id: &str, reply_ms: Option<u32>, at: &str) -> Result<(), DbError> {
        let state = if reply_ms.is_some() { "ok" } else { "fail" };
        self.0.with(|conn| {
            changed(conn.execute(
                "UPDATE proxies SET check_state = ?2, reply_ms = ?3, checked_at = ?4 WHERE id = ?1",
                (id, state, reply_ms, at),
            )?)
        })
    }

    /// Points the profile at a proxy, or at none; an unknown profile is `NotFound`.
    pub fn assign(&self, profile_id: &str, proxy_id: Option<&str>) -> Result<(), DbError> {
        self.0.with(|conn| {
            changed(conn.execute(
                "UPDATE profiles SET proxy_id = ?2 WHERE id = ?1",
                (profile_id, proxy_id),
            )?)
        })
    }

    /// New fields of a stored proxy; its profiles and its last check stay (the caller writes the new check).
    pub fn update(&self, id: &str, proxy: NewProxy) -> Result<(), DbError> {
        self.0.with(|conn| {
            changed(conn.execute(
                "UPDATE proxies SET scheme = ?2, host = ?3, port = ?4, login = ?5, secret_id = ?6 WHERE id = ?1",
                (
                    id,
                    &proxy.scheme,
                    &proxy.host,
                    proxy.port,
                    &proxy.login,
                    proxy.secret_id.map(|s| s.0),
                ),
            )?)
        })
    }

    /// The ids of the profiles that use the proxy.
    pub fn users(&self, id: &str) -> Result<Vec<String>, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare("SELECT id FROM profiles WHERE proxy_id = ?1")?;
            Ok(query
                .query_map([id], |row| row.get(0))?
                .collect::<Result<_, _>>()?)
        })
    }

    /// Deletes the proxy; its profiles go without one. The caller drops the password record afterwards.
    pub fn delete(&self, id: &str) -> Result<DeletedProxy, DbError> {
        let proxy = self.get(id)?;
        self.0.with(|conn| {
            let profiles: u32 = conn.query_row(
                "SELECT COUNT(*) FROM profiles WHERE proxy_id = ?1",
                [id],
                |row| row.get(0),
            )?;
            changed(conn.execute("DELETE FROM proxies WHERE id = ?1", [id])?)?;
            Ok(DeletedProxy {
                secret_id: proxy.secret_id,
                profiles,
            })
        })
    }
}
