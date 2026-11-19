//! `balances` (N02, ADR 0038): the last amount of each asset of a wallet in a network, with the time it was
//! fetched. A fetch that failed writes nothing, so the last data stays (D5).

use super::error::DbError;
use super::handle::Database;
use super::ids::new_id;

/// One amount of one fetch. `keep_zero`: a zero is stored even without a row (the native coin, so every wallet
/// has a time); otherwise a zero only updates a token the wallet held.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BalanceUpdate {
    pub wallet_id: String,
    pub chain_key: String,
    pub asset: String,
    pub amount_raw: String,
    pub decimals: u32,
    pub keep_zero: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Balance {
    pub chain_key: String,
    pub asset: String,
    pub amount_raw: String,
    pub decimals: u32,
    pub fetched_at: String,
}

#[derive(Debug, Clone)]
pub struct Balances(Database);

impl Balances {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    /// Writes one fetch in one transaction; returns how many rows it wrote. A refused row writes nothing.
    pub fn write(&self, updates: &[BalanceUpdate], fetched_at: &str) -> Result<usize, DbError> {
        self.0.with(|conn| {
            let batch = conn.transaction()?;
            let mut written = 0;
            for update in updates {
                written += write_one(&batch, update, fetched_at)?;
            }
            batch.commit()?;
            Ok(written)
        })
    }

    /// Every balance of a wallet, by network and asset.
    pub fn for_wallet(&self, wallet_id: &str) -> Result<Vec<Balance>, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare(
                "SELECT chain_key, asset, amount_raw, amount_decimals, fetched_at FROM balances \
                 WHERE wallet_id = ?1 ORDER BY chain_key, asset",
            )?;
            let rows = query.query_map([wallet_id], |row| {
                Ok(Balance {
                    chain_key: row.get(0)?,
                    asset: row.get(1)?,
                    amount_raw: row.get(2)?,
                    decimals: row.get(3)?,
                    fetched_at: row.get(4)?,
                })
            })?;
            Ok(rows.collect::<Result<Vec<_>, _>>()?)
        })
    }

    /// When the network was last read: the latest fetch of any wallet, if any.
    pub fn latest_fetched_at(&self, chain_key: &str) -> Result<Option<String>, DbError> {
        self.0.with(|conn| {
            Ok(conn.query_row(
                "SELECT max(fetched_at) FROM balances WHERE chain_key = ?1",
                [chain_key],
                |row| row.get(0),
            )?)
        })
    }
}

fn write_one(
    conn: &rusqlite::Connection,
    update: &BalanceUpdate,
    fetched_at: &str,
) -> Result<usize, DbError> {
    let params = (
        new_id(),
        &update.wallet_id,
        &update.chain_key,
        &update.asset,
        &update.amount_raw,
        update.decimals,
        fetched_at,
    );
    let sql = if update.amount_raw == "0" && !update.keep_zero {
        UPDATE_HELD
    } else {
        UPSERT
    };
    Ok(conn.execute(sql, params)?)
}

const UPSERT: &str = "INSERT INTO balances \
    (id, wallet_id, chain_key, asset, amount_raw, amount_decimals, fetched_at) \
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) \
    ON CONFLICT (wallet_id, chain_key, asset) DO UPDATE SET \
    amount_raw = excluded.amount_raw, amount_decimals = excluded.amount_decimals, \
    fetched_at = excluded.fetched_at";

/// A zero token: only a row that exists changes (`?1` is unused here but keeps one parameter list).
const UPDATE_HELD: &str = "UPDATE balances SET amount_raw = ?5, amount_decimals = ?6, fetched_at = ?7 \
    WHERE wallet_id = ?2 AND chain_key = ?3 AND asset = ?4 AND ?1 IS NOT NULL";
