//! `transactions` (N02, ADR 0038): the history of a wallet. One row per (wallet, network, hash, asset, direction);
//! a later fetch of the same row updates its status, fee and time (a pending entry settles).

use super::error::DbError;
use super::handle::Database;
use super::ids::new_id;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TxDirection {
    In,
    Out,
    /// From the wallet to itself.
    SelfTransfer,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TxStatus {
    Confirmed,
    Failed,
    Pending,
}

/// A fee in the smallest unit of the network's own coin: 18 decimals on EVM, 8 on Bitcoin, 9 on Solana.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Fee {
    pub raw: String,
    pub decimals: u32,
}

/// One side of a transaction; the fee is the network's, in its coin.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewTransaction {
    pub wallet_id: String,
    pub chain_key: String,
    pub hash: String,
    pub direction: TxDirection,
    pub asset: String,
    pub amount_raw: String,
    pub decimals: u32,
    pub fee: Option<Fee>,
    pub status: TxStatus,
    pub ts: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Transaction {
    pub chain_key: String,
    pub hash: String,
    pub direction: TxDirection,
    pub asset: String,
    pub amount_raw: String,
    pub decimals: u32,
    pub fee: Option<Fee>,
    pub status: TxStatus,
    pub ts: String,
}

impl TxDirection {
    fn as_str(self) -> &'static str {
        match self {
            Self::In => "in",
            Self::Out => "out",
            Self::SelfTransfer => "self",
        }
    }

    fn parse(text: &str) -> Option<Self> {
        [Self::In, Self::Out, Self::SelfTransfer]
            .into_iter()
            .find(|d| d.as_str() == text)
    }
}

impl TxStatus {
    fn as_str(self) -> &'static str {
        match self {
            Self::Confirmed => "confirmed",
            Self::Failed => "failed",
            Self::Pending => "pending",
        }
    }

    fn parse(text: &str) -> Option<Self> {
        [Self::Confirmed, Self::Failed, Self::Pending]
            .into_iter()
            .find(|s| s.as_str() == text)
    }
}

const UPSERT: &str = "INSERT INTO transactions (id, wallet_id, chain_key, hash, direction, asset, amount_raw, \
    amount_decimals, fee_raw, fee_decimals, status, ts) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12) \
    ON CONFLICT (wallet_id, chain_key, hash, asset, direction) DO UPDATE SET amount_raw = excluded.amount_raw, \
    fee_raw = excluded.fee_raw, fee_decimals = excluded.fee_decimals, status = excluded.status, ts = excluded.ts, \
    usd_raw = CASE WHEN excluded.amount_raw = amount_raw THEN usd_raw END, \
    usd_decimals = CASE WHEN excluded.amount_raw = amount_raw THEN usd_decimals END, \
    fee_usd_raw = CASE WHEN excluded.fee_raw IS fee_raw THEN fee_usd_raw END, \
    fee_usd_decimals = CASE WHEN excluded.fee_raw IS fee_raw THEN fee_usd_decimals END";

const READ: &str = "SELECT chain_key, hash, direction, asset, amount_raw, amount_decimals, fee_raw, fee_decimals, status, ts \
    FROM transactions WHERE wallet_id = ?1 ORDER BY ts DESC, hash, asset, direction LIMIT ?2 OFFSET ?3";

type Row = (
    String,
    String,
    String,
    String,
    String,
    u32,
    Option<String>,
    Option<u32>,
    String,
    String,
);

fn read(row: &rusqlite::Row<'_>) -> rusqlite::Result<Row> {
    Ok((
        row.get(0)?,
        row.get(1)?,
        row.get(2)?,
        row.get(3)?,
        row.get(4)?,
        row.get(5)?,
        row.get(6)?,
        row.get(7)?,
        row.get(8)?,
        row.get(9)?,
    ))
}

fn finish(row: Row) -> Result<Transaction, DbError> {
    let (
        chain_key,
        hash,
        direction,
        asset,
        amount_raw,
        decimals,
        fee_raw,
        fee_decimals,
        status,
        ts,
    ) = row;
    let fee = match (fee_raw, fee_decimals) {
        (Some(raw), Some(decimals)) => Some(Fee { raw, decimals }),
        (None, None) => None,
        _ => return Err(DbError::Corrupt),
    };
    Ok(Transaction {
        chain_key,
        hash,
        direction: TxDirection::parse(&direction).ok_or(DbError::Corrupt)?,
        asset,
        amount_raw,
        decimals,
        fee,
        status: TxStatus::parse(&status).ok_or(DbError::Corrupt)?,
        ts,
    })
}

fn write_one(conn: &rusqlite::Connection, entry: &NewTransaction) -> Result<usize, DbError> {
    let fee_raw = entry.fee.as_ref().map(|fee| fee.raw.as_str());
    let fee_decimals = entry.fee.as_ref().map(|fee| fee.decimals);
    Ok(conn.execute(
        UPSERT,
        rusqlite::params![
            new_id(),
            entry.wallet_id,
            entry.chain_key,
            entry.hash,
            entry.direction.as_str(),
            entry.asset,
            entry.amount_raw,
            entry.decimals,
            fee_raw,
            fee_decimals,
            entry.status.as_str(),
            entry.ts,
        ],
    )?)
}

#[derive(Debug, Clone)]
pub struct Transactions(Database);

impl Transactions {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    pub(super) fn database(&self) -> &Database {
        &self.0
    }

    /// Writes one page in one transaction; returns how many rows it wrote. A refused entry writes nothing.
    pub fn write(&self, entries: &[NewTransaction]) -> Result<usize, DbError> {
        self.0.with(|conn| {
            let batch = conn.transaction()?;
            let mut written = 0;
            for entry in entries {
                written += write_one(&batch, entry)?;
            }
            batch.commit()?;
            Ok(written)
        })
    }

    /// A page of the history of a wallet, newest first.
    pub fn for_wallet(
        &self,
        wallet_id: &str,
        limit: u32,
        offset: u32,
    ) -> Result<Vec<Transaction>, DbError> {
        let rows = self.0.with(|conn| {
            let mut query = conn.prepare(READ)?;
            let rows = query.query_map(rusqlite::params![wallet_id, limit, offset], read)?;
            Ok(rows.collect::<Result<Vec<_>, _>>()?)
        })?;
        rows.into_iter().map(finish).collect()
    }

    /// Whether the hash of this asset is stored and no longer pending: a later page of the history needs no reading.
    pub fn is_settled(
        &self,
        wallet_id: &str,
        chain_key: &str,
        hash: &str,
        asset: &str,
    ) -> Result<bool, DbError> {
        self.0.with(|conn| {
            Ok(conn.query_row(
                "SELECT EXISTS (SELECT 1 FROM transactions WHERE wallet_id = ?1 AND chain_key = ?2 \
                 AND hash = ?3 AND asset = ?4 AND status <> 'pending')",
                (wallet_id, chain_key, hash, asset),
                |row| row.get(0),
            )?)
        })
    }
}
