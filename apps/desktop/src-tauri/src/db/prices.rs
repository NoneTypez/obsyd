//! `prices` (D01, ADR 0039): the last USD price of each asset, exact digits and a scale, the 24-hour change in
//! whole basis points and the time of the fetch. A fetch that failed writes nothing, so the last prices stay.

use super::error::DbError;
use super::handle::Database;
use super::ids::new_id;

/// One price of one fetch; `asset` is the asset as `balances` names it (a symbol of the token list).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PriceUpdate {
    pub asset: String,
    pub usd_raw: String,
    pub usd_decimals: u32,
    pub change_24h_bp: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Price {
    pub asset: String,
    pub usd_raw: String,
    pub usd_decimals: u32,
    pub change_24h_bp: Option<i64>,
    pub fetched_at: String,
}

#[derive(Debug, Clone)]
pub struct Prices(Database);

const UPSERT: &str = "INSERT INTO prices (id, asset, usd_raw, usd_decimals, change_24h_bp, fetched_at) \
    VALUES (?1, ?2, ?3, ?4, ?5, ?6) \
    ON CONFLICT (asset) DO UPDATE SET usd_raw = excluded.usd_raw, usd_decimals = excluded.usd_decimals, \
    change_24h_bp = excluded.change_24h_bp, fetched_at = excluded.fetched_at";

impl Prices {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    /// Writes one fetch in one transaction; returns how many prices it wrote.
    pub fn write(&self, updates: &[PriceUpdate], fetched_at: &str) -> Result<usize, DbError> {
        self.0.with(|conn| {
            let batch = conn.transaction()?;
            let mut written = 0;
            for update in updates {
                written += batch.execute(
                    UPSERT,
                    (
                        new_id(),
                        &update.asset,
                        &update.usd_raw,
                        update.usd_decimals,
                        update.change_24h_bp,
                        fetched_at,
                    ),
                )?;
            }
            batch.commit()?;
            Ok(written)
        })
    }

    /// Every stored price, by asset.
    pub fn all(&self) -> Result<Vec<Price>, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare(
                "SELECT asset, usd_raw, usd_decimals, change_24h_bp, fetched_at FROM prices ORDER BY asset",
            )?;
            let rows = query.query_map([], |row| {
                Ok(Price {
                    asset: row.get(0)?,
                    usd_raw: row.get(1)?,
                    usd_decimals: row.get(2)?,
                    change_24h_bp: row.get(3)?,
                    fetched_at: row.get(4)?,
                })
            })?;
            Ok(rows.collect::<Result<Vec<_>, _>>()?)
        })
    }

    /// When prices were last fetched, if ever.
    pub fn latest_fetched_at(&self) -> Result<Option<String>, DbError> {
        self.0.with(|conn| {
            Ok(conn.query_row("SELECT max(fetched_at) FROM prices", [], |row| row.get(0))?)
        })
    }
}
