//! The exchanges list of the screen (E02): per exchange with accounts, how many accounts and how many wallets have
//! their own deposit address there; and how many wallets there are in all («41 of 112»). Since E04 (ADR 0062) also
//! the value of its stored balances, the oldest last read of its accounts and whether a last read failed.

use std::collections::HashMap;

use super::decimal::DecimalSum;
use super::error::DbError;
use super::exchange_balances::DOWN;
use super::handle::Database;
use super::valuation::Usd;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExchangeSummary {
    /// The ccxt id of the exchange.
    pub exchange: String,
    pub accounts: u32,
    /// Distinct wallets with a deposit address on any account of the exchange.
    pub with_address: u32,
    /// The valued assets of its accounts added up; `None` when none is valued.
    pub usd: Option<Usd>,
    /// The oldest last read of its accounts (ISO UTC); `None` before any read.
    pub updated_at: Option<String>,
    /// The last read of some account failed: the exchange is «not responding».
    pub down: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExchangeCounts {
    /// Exchanges with at least one account, by id.
    pub exchanges: Vec<ExchangeSummary>,
    pub wallet_count: u32,
}

#[derive(Debug, Clone)]
pub struct ExchangeOverview(Database);

impl ExchangeOverview {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    pub fn read(&self) -> Result<ExchangeCounts, DbError> {
        self.0.with(|conn| {
            let mut values = values_by_exchange(conn)?;
            let mut query = conn.prepare(&format!(
                "SELECT a.exchange, COUNT(DISTINCT a.id), COUNT(DISTINCT CASE WHEN d.address IS NOT NULL THEN d.wallet_id END), MIN(r.read_at), \
                 COALESCE(MAX({DOWN}), 0) \
                 FROM exchange_accounts a \
                 LEFT JOIN wallet_exchange_addresses d ON d.exchange_account_id = a.id \
                 LEFT JOIN exchange_reads r ON r.account_id = a.id \
                 GROUP BY a.exchange ORDER BY a.exchange"
            ))?;
            let rows = query.query_map([], |row| {
                let exchange: String = row.get(0)?;
                Ok(ExchangeSummary {
                    usd: values.remove(&exchange),
                    exchange,
                    accounts: row.get(1)?,
                    with_address: row.get(2)?,
                    updated_at: row.get(3)?,
                    down: row.get(4)?,
                })
            })?;
            let exchanges = rows.collect::<Result<_, _>>()?;
            let wallet_count =
                conn.query_row("SELECT COUNT(*) FROM wallets", [], |row| row.get(0))?;
            Ok(ExchangeCounts {
                exchanges,
                wallet_count,
            })
        })
    }
}

/// The exact sum of the valued assets of each exchange.
fn values_by_exchange(conn: &rusqlite::Connection) -> Result<HashMap<String, Usd>, DbError> {
    let mut query = conn.prepare(
        "SELECT a.exchange, b.usd_raw, b.usd_decimals FROM exchange_balances b \
         JOIN exchange_accounts a ON a.id = b.account_id WHERE b.usd_raw IS NOT NULL",
    )?;
    let rows = query.query_map([], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, u32>(2)?,
        ))
    })?;
    let mut sums: HashMap<String, DecimalSum> = HashMap::new();
    for row in rows {
        let (exchange, raw, decimals) = row?;
        sums.entry(exchange).or_default().add(&raw, decimals);
    }
    Ok(sums
        .into_iter()
        .filter_map(|(exchange, sum)| {
            let (raw, decimals) = sum.raw()?;
            Some((exchange, Usd { raw, decimals }))
        })
        .collect())
}
