//! `custom_evm_chains` (N01, ADR 0036): own EVM networks — label, chain id, RPC address, symbol. The command
//! checks the chain id at the RPC before it stores; this layer stores and reads.

use super::error::{DbError, Violation};
use super::handle::Database;
use super::ids::new_id;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewEvmChain {
    pub label: String,
    pub chain_id: u64,
    pub rpc_url: String,
    pub symbol: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EvmChain {
    pub id: String,
    pub label: String,
    pub chain_id: u64,
    pub rpc_url: String,
    pub symbol: String,
}

#[derive(Debug, Clone)]
pub struct EvmChains(Database);

const COLUMNS: &str = "id, label, chain_id, rpc_url, symbol";

fn read(row: &rusqlite::Row<'_>) -> rusqlite::Result<EvmChain> {
    let chain_id: i64 = row.get(2)?;
    Ok(EvmChain {
        id: row.get(0)?,
        label: row.get(1)?,
        chain_id: u64::try_from(chain_id).unwrap_or(0),
        rpc_url: row.get(3)?,
        symbol: row.get(4)?,
    })
}

impl EvmChains {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    pub fn insert(&self, chain: NewEvmChain) -> Result<String, DbError> {
        let chain_id =
            i64::try_from(chain.chain_id).map_err(|_| DbError::Violation(Violation::Other))?;
        let id = new_id();
        self.0.with(|conn| {
            conn.execute(
                "INSERT INTO custom_evm_chains (id, label, chain_id, rpc_url, symbol) \
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                (&id, &chain.label, chain_id, &chain.rpc_url, &chain.symbol),
            )?;
            Ok(())
        })?;
        Ok(id)
    }

    pub fn list(&self) -> Result<Vec<EvmChain>, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare(&format!(
                "SELECT {COLUMNS} FROM custom_evm_chains ORDER BY created_at, rowid"
            ))?;
            Ok(query.query_map([], read)?.collect::<Result<Vec<_>, _>>()?)
        })
    }

    pub fn by_chain_id(&self, chain_id: u64) -> Result<Option<EvmChain>, DbError> {
        let Ok(chain_id) = i64::try_from(chain_id) else {
            return Ok(None);
        };
        self.0.with(|conn| {
            let mut query = conn.prepare(&format!(
                "SELECT {COLUMNS} FROM custom_evm_chains WHERE chain_id = ?1"
            ))?;
            Ok(query.query_map([chain_id], read)?.next().transpose()?)
        })
    }
}
