//! Deposit addresses of wallets on an exchange (E05, ADR 0063). A row binds a wallet to one exchange account in
//! one network; its address is entered by hand, read from a CSV file or pulled through the exchange's API, or it
//! still waits (NULL). One address belongs to one wallet (`UNIQUE (network, address)`): a shared address is
//! refused here and never offered as a default (Product/05 rule 6). Clearing keeps the binding.

use rusqlite::{OptionalExtension, Row, params};

use super::error::DbError;
use super::handle::Database;
use super::ids::new_id;

/// Where an address came from.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AddressSource {
    Manual,
    Csv,
    Api,
}

impl AddressSource {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Manual => "manual",
            Self::Csv => "csv",
            Self::Api => "api",
        }
    }

    fn from_stored(text: &str) -> Self {
        match text {
            "csv" => Self::Csv,
            "api" => Self::Api,
            _ => Self::Manual,
        }
    }
}

/// A wallet bound to an exchange account in one network.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Binding {
    pub wallet_id: String,
    pub account_id: String,
    pub network: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewAddress {
    pub address: String,
    pub memo: Option<String>,
    pub source: AddressSource,
}

/// One row of the deposit addresses tab.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DepositRow {
    pub id: String,
    pub wallet_id: String,
    pub wallet_label: String,
    pub wallet_address: String,
    pub wallet_chain: String,
    pub account_id: String,
    pub account_label: String,
    pub network: String,
    pub address: Option<String>,
    pub memo: Option<String>,
    pub source: Option<AddressSource>,
}

/// A binding still without an address.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Waiting {
    pub id: String,
    pub wallet_id: String,
    pub account_id: String,
    pub network: String,
}

#[derive(Debug, Clone)]
pub struct DepositAddresses(Database);

const ROW: &str = "SELECT d.id, d.wallet_id, w.label, w.address, w.chain_key, d.exchange_account_id, a.label, \
     d.network, d.address, d.memo, d.source \
     FROM wallet_exchange_addresses d JOIN wallets w ON w.id = d.wallet_id \
     JOIN exchange_accounts a ON a.id = d.exchange_account_id";

fn deposit_row(row: &Row<'_>) -> rusqlite::Result<DepositRow> {
    Ok(DepositRow {
        id: row.get(0)?,
        wallet_id: row.get(1)?,
        wallet_label: row.get(2)?,
        wallet_address: row.get(3)?,
        wallet_chain: row.get(4)?,
        account_id: row.get(5)?,
        account_label: row.get(6)?,
        network: row.get(7)?,
        address: row.get(8)?,
        memo: row.get(9)?,
        source: row
            .get::<_, Option<String>>(10)?
            .map(|text| AddressSource::from_stored(&text)),
    })
}

impl DepositAddresses {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    /// Every binding of the exchange's accounts: rows with an address first, each part in the order written.
    pub fn list(&self, exchange: &str) -> Result<Vec<DepositRow>, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare(&format!(
                "{ROW} WHERE a.exchange = ?1 ORDER BY d.address IS NULL, d.created_at, d.rowid"
            ))?;
            let rows = query.query_map([exchange], deposit_row)?;
            Ok(rows.collect::<Result<_, _>>()?)
        })
    }

    /// Binds the wallet without touching an address it already has; returns the row id.
    pub fn bind(&self, binding: &Binding) -> Result<String, DbError> {
        self.0.with(|conn| {
            conn.execute(
                "INSERT INTO wallet_exchange_addresses (id, wallet_id, exchange_account_id, network) \
                 VALUES (?1, ?2, ?3, ?4) \
                 ON CONFLICT (wallet_id, exchange_account_id, network) DO NOTHING",
                params![new_id(), binding.wallet_id, binding.account_id, binding.network],
            )?;
            Ok(conn.query_row(
                "SELECT id FROM wallet_exchange_addresses \
                 WHERE wallet_id = ?1 AND exchange_account_id = ?2 AND network = ?3",
                params![binding.wallet_id, binding.account_id, binding.network],
                |row| row.get(0),
            )?)
        })
    }

    /// Writes the address of a binding (new or replaced); an address of another binding is a
    /// `Violation::ExchangeAddressShared` and nothing changes.
    pub fn set(&self, binding: &Binding, address: &NewAddress) -> Result<String, DbError> {
        self.0.with(|conn| {
            Ok(conn.query_row(
                "INSERT INTO wallet_exchange_addresses \
                     (id, wallet_id, exchange_account_id, network, address, memo, source) \
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) \
                 ON CONFLICT (wallet_id, exchange_account_id, network) DO UPDATE \
                 SET address = excluded.address, memo = excluded.memo, source = excluded.source \
                 RETURNING id",
                params![
                    new_id(),
                    binding.wallet_id,
                    binding.account_id,
                    binding.network,
                    address.address,
                    address.memo,
                    address.source.as_str()
                ],
                |row| row.get(0),
            )?)
        })
    }

    /// Takes the address off the given rows of this exchange; the bindings stay. Returns how many changed.
    pub fn clear(&self, exchange: &str, ids: &[String]) -> Result<usize, DbError> {
        self.0.with(|conn| {
            let mut cleared = 0;
            for id in ids {
                cleared += conn.execute(
                    "UPDATE wallet_exchange_addresses SET address = NULL, memo = NULL, source = NULL \
                     WHERE id = ?1 AND address IS NOT NULL AND exchange_account_id IN \
                         (SELECT id FROM exchange_accounts WHERE exchange = ?2)",
                    params![id, exchange],
                )?;
            }
            Ok(cleared)
        })
    }

    /// The bindings of the exchange still waiting for an address, by account and network.
    pub fn waiting(&self, exchange: &str) -> Result<Vec<Waiting>, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare(
                "SELECT d.id, d.wallet_id, d.exchange_account_id, d.network \
                 FROM wallet_exchange_addresses d JOIN exchange_accounts a ON a.id = d.exchange_account_id \
                 WHERE a.exchange = ?1 AND d.address IS NULL \
                 ORDER BY a.kind <> 'main', a.created_at, a.rowid, d.network, d.created_at, d.rowid",
            )?;
            let rows = query.query_map([exchange], |row| {
                Ok(Waiting {
                    id: row.get(0)?,
                    wallet_id: row.get(1)?,
                    account_id: row.get(2)?,
                    network: row.get(3)?,
                })
            })?;
            Ok(rows.collect::<Result<_, _>>()?)
        })
    }

    /// The wallet that owns this deposit address, if any.
    pub fn owner_of(&self, network: &str, address: &str) -> Result<Option<String>, DbError> {
        self.0.with(|conn| {
            Ok(conn
                .query_row(
                    "SELECT wallet_id FROM wallet_exchange_addresses WHERE network = ?1 AND address = ?2",
                    [network, address],
                    |row| row.get(0),
                )
                .optional()?)
        })
    }
}
