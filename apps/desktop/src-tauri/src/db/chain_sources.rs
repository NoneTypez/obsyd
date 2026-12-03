//! `chain_sources` (X02, ADR 0037): an own RPC address of a network that replaces its public default source.
//! The settings screen (S02) writes rows and the API key; the connection monitor reads the address.

use super::error::DbError;
use super::handle::Database;
use super::ids::new_id;
use crate::vault::SecretId;

/// The own source of a network as stored: its RPC address (never with its key) and the vault record of the key.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OwnSource {
    pub chain_key: String,
    pub rpc_url: String,
    pub secret_id: Option<SecretId>,
}

const SECRET_IDS: &str =
    "SELECT secret_id FROM chain_sources WHERE chain_key = ?1 AND secret_id IS NOT NULL";

#[derive(Debug, Clone)]
pub struct ChainSources(Database);

impl ChainSources {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    pub fn insert(&self, chain_key: &str, rpc_url: &str) -> Result<String, DbError> {
        let id = new_id();
        self.0.with(|conn| {
            conn.execute(
                "INSERT INTO chain_sources (id, chain_key, rpc_url) VALUES (?1, ?2, ?3)",
                (&id, chain_key, rpc_url),
            )?;
            Ok(())
        })?;
        Ok(id)
    }

    /// The own RPC address of a network: the first row added for it, or `None` (the public source stays).
    pub fn for_chain(&self, chain_key: &str) -> Result<Option<String>, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare(
                "SELECT rpc_url FROM chain_sources WHERE chain_key = ?1 ORDER BY created_at, rowid LIMIT 1",
            )?;
            Ok(query.query_map([chain_key], |row| row.get(0))?.next().transpose()?)
        })
    }

    /// The own source of a network (S02): every earlier row of it goes; returns the key records they pointed at, for
    /// the caller to delete from the vault in the same transaction.
    pub fn set(
        &self,
        chain_key: &str,
        rpc_url: &str,
        secret_id: Option<SecretId>,
    ) -> Result<Vec<SecretId>, DbError> {
        let dropped = self.clear(chain_key)?;
        let id = new_id();
        self.0.with(|conn| {
            conn.execute(
                "INSERT INTO chain_sources (id, chain_key, rpc_url, secret_id) VALUES (?1, ?2, ?3, ?4)",
                (&id, chain_key, rpc_url, secret_id.map(|s| s.0)),
            )?;
            Ok(())
        })?;
        Ok(dropped)
    }

    /// Back to the public source: the network's rows go; returns the key records they pointed at.
    pub fn clear(&self, chain_key: &str) -> Result<Vec<SecretId>, DbError> {
        self.0.with(|conn| {
            let ids: Vec<u32> = conn
                .prepare(SECRET_IDS)?
                .query_map([chain_key], |row| row.get(0))?
                .collect::<Result<_, _>>()?;
            conn.execute(
                "DELETE FROM chain_sources WHERE chain_key = ?1",
                [chain_key],
            )?;
            Ok(ids.into_iter().map(SecretId).collect())
        })
    }

    /// The own source of every network that has one: its first row.
    pub fn list(&self) -> Result<Vec<OwnSource>, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare(
                "SELECT chain_key, rpc_url, secret_id FROM chain_sources c WHERE rowid = \
                 (SELECT rowid FROM chain_sources WHERE chain_key = c.chain_key ORDER BY created_at, rowid LIMIT 1) \
                 ORDER BY chain_key",
            )?;
            let rows = query.query_map([], |row| {
                Ok(OwnSource {
                    chain_key: row.get(0)?,
                    rpc_url: row.get(1)?,
                    secret_id: row.get::<_, Option<u32>>(2)?.map(SecretId),
                })
            })?;
            Ok(rows.collect::<Result<_, _>>()?)
        })
    }
}
