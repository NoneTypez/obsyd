//! `chain_sources` (X02, ADR 0037): an own RPC address of a network that replaces its public default source.
//! The settings screen (S02) writes rows and the API key; the connection monitor reads the address.

use super::error::DbError;
use super::handle::Database;
use super::ids::new_id;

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
}
