//! The exchanges list of the screen (E02): per exchange with accounts, how many accounts and how many wallets have
//! their own deposit address there; and how many wallets there are in all («41 of 112»). Balances come with E04.

use super::error::DbError;
use super::handle::Database;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExchangeSummary {
    /// The ccxt id of the exchange.
    pub exchange: String,
    pub accounts: u32,
    /// Distinct wallets with a deposit address on any account of the exchange.
    pub with_address: u32,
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
            let mut query = conn.prepare(
                "SELECT a.exchange, COUNT(DISTINCT a.id), COUNT(DISTINCT d.wallet_id) \
                 FROM exchange_accounts a \
                 LEFT JOIN wallet_exchange_addresses d ON d.exchange_account_id = a.id \
                 GROUP BY a.exchange ORDER BY a.exchange",
            )?;
            let rows = query.query_map([], |row| {
                Ok(ExchangeSummary {
                    exchange: row.get(0)?,
                    accounts: row.get(1)?,
                    with_address: row.get(2)?,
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
