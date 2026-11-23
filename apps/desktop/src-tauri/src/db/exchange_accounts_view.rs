//! The accounts tab of an exchange card (E03): the main account first, then its sub-accounts in the order they were
//! added, each with its label, UID, the rights of its last key check and the wallets with their own deposit address
//! on it, and (E04) the value of its stored balances. No key and no vault record leave here.

use super::decimal::DecimalSum;
use super::error::DbError;
use super::exchanges::ExchangeKind;
use super::handle::Database;
use super::valuation::Usd;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AccountView {
    pub id: String,
    pub kind: ExchangeKind,
    pub label: String,
    /// The UID on the exchange; `None` for a main account until a check reports it.
    pub external_id: Option<String>,
    /// `read,spot,withdraw`, a `?` after a right the exchange does not report (E02).
    pub permissions: String,
    /// Distinct wallets with a deposit address on this account.
    pub wallets: u32,
    /// The valued assets of the account added up; `None` when none is valued.
    pub usd: Option<Usd>,
}

#[derive(Debug, Clone)]
pub struct ExchangeAccountsView(Database);

impl ExchangeAccountsView {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    pub fn read(&self, exchange: &str) -> Result<Vec<AccountView>, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare(
                "SELECT a.id, a.kind, a.label, a.external_id, a.permissions, COUNT(DISTINCT CASE WHEN d.address IS NOT NULL THEN d.wallet_id END) \
                 FROM exchange_accounts a \
                 LEFT JOIN wallet_exchange_addresses d ON d.exchange_account_id = a.id \
                 WHERE a.exchange = ?1 \
                 GROUP BY a.id ORDER BY a.kind <> 'main', a.created_at, a.rowid",
            )?;
            let rows = query.query_map([exchange], |row| {
                Ok(AccountView {
                    id: row.get(0)?,
                    kind: ExchangeKind::from_stored(&row.get::<_, String>(1)?),
                    label: row.get(2)?,
                    external_id: row.get(3)?,
                    permissions: row.get(4)?,
                    wallets: row.get(5)?,
                    usd: None,
                })
            })?;
            let mut views: Vec<AccountView> = rows.collect::<Result<_, _>>()?;
            for view in &mut views {
                view.usd = value_of(conn, &view.id)?;
            }
            Ok(views)
        })
    }
}

fn value_of(conn: &rusqlite::Connection, account_id: &str) -> Result<Option<Usd>, DbError> {
    let mut query = conn.prepare(
        "SELECT usd_raw, usd_decimals FROM exchange_balances WHERE account_id = ?1 AND usd_raw IS NOT NULL",
    )?;
    let rows = query.query_map([account_id], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, u32>(1)?))
    })?;
    let mut sum = DecimalSum::default();
    for row in rows {
        let (raw, decimals) = row?;
        sum.add(&raw, decimals);
    }
    Ok(sum.raw().map(|(raw, decimals)| Usd { raw, decimals }))
}
