//! `exchange_balances` and `exchange_reads` (E04, ADR 0062): the spot assets of an exchange account as of its last
//! read, valued with the stored price of their symbol. A read replaces the account's assets in one transaction; a
//! failed read writes only its time, so the last data stays and the account reads «not responding».

use std::collections::HashSet;

use super::decimal::{DecimalSum, multiply, parse_decimal_text};
use super::error::DbError;
use super::handle::Database;
use super::ids::new_id;
use super::valuation::Usd;

/// One asset of a read: the symbol in capitals and the exact amounts as digits and a scale.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExchangeAsset {
    pub asset: String,
    pub free: (String, u32),
    pub locked: (String, u32),
}

impl ExchangeAsset {
    /// The asset as the exchange wrote it: `None` for an empty symbol or an amount that is not a plain number.
    pub fn parse(symbol: &str, free: &str, locked: &str) -> Option<Self> {
        let asset = symbol.trim().to_ascii_uppercase();
        if asset.is_empty() {
            return None;
        }
        Some(Self {
            asset,
            free: parse_decimal_text(free.trim())?,
            locked: parse_decimal_text(locked.trim())?,
        })
    }

    fn is_zero(&self) -> bool {
        self.free.0 == "0" && self.locked.0 == "0"
    }
}

/// A stored asset with its price and value, when it has them.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExchangeHolding {
    pub asset: String,
    pub free: (String, u32),
    pub locked: (String, u32),
    pub price: Option<Usd>,
    pub usd: Option<Usd>,
}

/// The balances of one account: the assets, the time of the last read and whether the last read failed.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct AccountHoldings {
    pub holdings: Vec<ExchangeHolding>,
    pub read_at: Option<String>,
    pub down: bool,
}

#[derive(Debug, Clone)]
pub struct ExchangeBalances(Database);

/// An account whose last failure is later than its last read (or that was never read).
pub(super) const DOWN: &str =
    "r.failed_at IS NOT NULL AND (r.read_at IS NULL OR r.failed_at > r.read_at)";

impl ExchangeBalances {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    /// Replaces the assets of the account with one read (zeros are not stored) and records its time. Returns how many
    /// assets are stored.
    pub fn replace(
        &self,
        account_id: &str,
        assets: &[ExchangeAsset],
        now: &str,
    ) -> Result<usize, DbError> {
        self.0.with(|conn| {
            let batch = conn.transaction()?;
            batch.execute(
                "DELETE FROM exchange_balances WHERE account_id = ?1",
                [account_id],
            )?;
            let mut written = 0;
            for asset in assets.iter().filter(|a| !a.is_zero()) {
                written += batch.execute(
                    "INSERT INTO exchange_balances \
                     (id, account_id, asset, free_raw, free_decimals, locked_raw, locked_decimals) \
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) \
                     ON CONFLICT (account_id, asset) DO NOTHING",
                    (
                        new_id(),
                        account_id,
                        &asset.asset,
                        &asset.free.0,
                        asset.free.1,
                        &asset.locked.0,
                        asset.locked.1,
                    ),
                )?;
            }
            batch.execute(
                "INSERT INTO exchange_reads (account_id, read_at) VALUES (?1, ?2) \
                 ON CONFLICT (account_id) DO UPDATE SET read_at = excluded.read_at",
                (account_id, now),
            )?;
            batch.commit()?;
            Ok(written)
        })
    }

    /// A read that failed: its time only; the assets of the last read stay.
    pub fn mark_failed(&self, account_id: &str, now: &str) -> Result<(), DbError> {
        self.0.with(|conn| {
            conn.execute(
                "INSERT INTO exchange_reads (account_id, failed_at) VALUES (?1, ?2) \
                 ON CONFLICT (account_id) DO UPDATE SET failed_at = excluded.failed_at",
                (account_id, now),
            )?;
            Ok(())
        })
    }

    /// Values every stored asset whose symbol is `priced` and has a stored price: (free + locked) × price, exactly;
    /// any other asset loses its value. Returns how many assets have a value.
    pub fn revalue(&self, priced: &[String]) -> Result<usize, DbError> {
        let priced: HashSet<&str> = priced.iter().map(String::as_str).collect();
        self.0.with(|conn| {
            let batch = conn.transaction()?;
            let rows = {
                let mut query = batch.prepare(
                    "SELECT b.id, b.asset, b.free_raw, b.free_decimals, b.locked_raw, b.locked_decimals, \
                     p.usd_raw, p.usd_decimals FROM exchange_balances b LEFT JOIN prices p ON p.asset = b.asset",
                )?;
                let rows = query.query_map([], |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, String>(1)?,
                        (row.get::<_, String>(2)?, row.get::<_, u32>(3)?),
                        (row.get::<_, String>(4)?, row.get::<_, u32>(5)?),
                        row.get::<_, Option<String>>(6)?.zip(row.get::<_, Option<u32>>(7)?),
                    ))
                })?;
                rows.collect::<Result<Vec<_>, _>>()?
            };
            let mut valued = 0;
            for (id, asset, free, locked, price) in rows {
                let value = price
                    .filter(|_| priced.contains(asset.as_str()))
                    .and_then(|(usd, scale)| value_of(&free, &locked, &usd, scale));
                valued += usize::from(value.is_some());
                let (raw, decimals) = value.unzip();
                batch.execute(
                    "UPDATE exchange_balances SET usd_raw = ?2, usd_decimals = ?3 WHERE id = ?1",
                    (&id, raw, decimals),
                )?;
            }
            batch.commit()?;
            Ok(valued)
        })
    }

    /// The assets of one account by symbol, with the time of its last read; a price only on a valued asset.
    pub fn of_account(&self, account_id: &str) -> Result<AccountHoldings, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare(
                "SELECT b.asset, b.free_raw, b.free_decimals, b.locked_raw, b.locked_decimals, \
                 b.usd_raw, b.usd_decimals, p.usd_raw, p.usd_decimals \
                 FROM exchange_balances b LEFT JOIN prices p ON p.asset = b.asset AND b.usd_raw IS NOT NULL \
                 WHERE b.account_id = ?1 ORDER BY b.asset",
            )?;
            let rows = query.query_map([account_id], |row| {
                let usd = |raw: usize, decimals: usize| -> rusqlite::Result<Option<Usd>> {
                    Ok(row
                        .get::<_, Option<String>>(raw)?
                        .zip(row.get::<_, Option<u32>>(decimals)?)
                        .map(|(raw, decimals)| Usd { raw, decimals }))
                };
                Ok(ExchangeHolding {
                    asset: row.get(0)?,
                    free: (row.get(1)?, row.get(2)?),
                    locked: (row.get(3)?, row.get(4)?),
                    usd: usd(5, 6)?,
                    price: usd(7, 8)?,
                })
            })?;
            let holdings = rows.collect::<Result<Vec<_>, _>>()?;
            let read = conn.query_row(
                &format!(
                    "SELECT r.read_at, {DOWN} FROM exchange_reads r WHERE r.account_id = ?1"
                ),
                [account_id],
                |row| Ok((row.get::<_, Option<String>>(0)?, row.get::<_, bool>(1)?)),
            );
            let (read_at, down) = match read {
                Ok(read) => read,
                Err(rusqlite::Error::QueryReturnedNoRows) => (None, false),
                Err(error) => return Err(error.into()),
            };
            Ok(AccountHoldings {
                holdings,
                read_at,
                down,
            })
        })
    }
}

/// (free + locked) × price.
fn value_of(
    free: &(String, u32),
    locked: &(String, u32),
    price: &str,
    scale: u32,
) -> Option<(String, u32)> {
    let mut amount = DecimalSum::default();
    amount.add(&free.0, free.1)?;
    amount.add(&locked.0, locked.1)?;
    let (digits, amount_scale) = amount.raw()?;
    multiply(&digits, amount_scale, price, scale)
}
