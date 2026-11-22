//! Exchange accounts and the deposit addresses of wallets ([[0009]] rules 2 and 3). An address belongs to one
//! wallet; nothing here ever offers a shared address as a default.

use crate::vault::SecretId;

use super::error::DbError;
use super::handle::Database;
use super::ids::new_id;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ExchangeKind {
    Main,
    Sub,
}

impl ExchangeKind {
    fn as_str(self) -> &'static str {
        match self {
            Self::Main => "main",
            Self::Sub => "sub",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewExchangeAccount {
    pub exchange: String,
    pub kind: ExchangeKind,
    pub parent_id: Option<String>,
    pub label: String,
    pub external_id: Option<String>,
    pub secret_id: Option<SecretId>,
    pub permissions: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewDepositAddress {
    pub wallet_id: String,
    pub exchange_account_id: String,
    pub network: String,
    pub address: String,
    pub memo: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DepositAddress {
    pub id: String,
    pub exchange_account_id: String,
    pub network: String,
    pub address: String,
    pub memo: Option<String>,
}

#[derive(Debug, Clone)]
pub struct Exchanges(Database);

impl Exchanges {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    pub fn add_account(&self, account: NewExchangeAccount) -> Result<String, DbError> {
        let id = new_id();
        self.0.with(|conn| {
            conn.execute(
                "INSERT INTO exchange_accounts \
                     (id, exchange, kind, parent_id, label, external_id, secret_id, permissions) \
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                (
                    &id,
                    &account.exchange,
                    account.kind.as_str(),
                    &account.parent_id,
                    &account.label,
                    &account.external_id,
                    account.secret_id.map(|secret| secret.0),
                    &account.permissions,
                ),
            )?;
            Ok(())
        })?;
        Ok(id)
    }

    /// The exchange (ccxt id) and the vault record of an account, for the signer (E01). `None`: no such account.
    pub fn signing_account(&self, id: &str) -> Result<Option<(String, Option<SecretId>)>, DbError> {
        self.0.with(|conn| {
            match conn.query_row(
                "SELECT exchange, secret_id FROM exchange_accounts WHERE id = ?1",
                [id],
                |row| Ok((row.get(0)?, row.get::<_, Option<u32>>(1)?.map(SecretId))),
            ) {
                Ok(account) => Ok(Some(account)),
                Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
                Err(error) => Err(error.into()),
            }
        })
    }

    pub fn set_deposit_address(&self, deposit: NewDepositAddress) -> Result<String, DbError> {
        let id = new_id();
        self.0.with(|conn| {
            conn.execute(
                "INSERT INTO wallet_exchange_addresses \
                     (id, wallet_id, exchange_account_id, network, address, memo) \
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                (
                    &id,
                    &deposit.wallet_id,
                    &deposit.exchange_account_id,
                    &deposit.network,
                    &deposit.address,
                    &deposit.memo,
                ),
            )?;
            Ok(())
        })?;
        Ok(id)
    }

    pub fn deposit_addresses(&self, wallet_id: &str) -> Result<Vec<DepositAddress>, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare(
                "SELECT id, exchange_account_id, network, address, memo \
                 FROM wallet_exchange_addresses WHERE wallet_id = ?1 ORDER BY created_at, rowid",
            )?;
            let rows = query.query_map([wallet_id], |row| {
                Ok(DepositAddress {
                    id: row.get(0)?,
                    exchange_account_id: row.get(1)?,
                    network: row.get(2)?,
                    address: row.get(3)?,
                    memo: row.get(4)?,
                })
            })?;
            Ok(rows.collect::<Result<_, _>>()?)
        })
    }

    /// The wallet that owns this deposit address, if any.
    pub fn owner_of(&self, network: &str, address: &str) -> Result<Option<String>, DbError> {
        self.0.with(|conn| {
            match conn.query_row(
                "SELECT wallet_id FROM wallet_exchange_addresses WHERE network = ?1 AND address = ?2",
                [network, address],
                |row| row.get(0),
            ) {
                Ok(owner) => Ok(Some(owner)),
                Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
                Err(error) => Err(error.into()),
            }
        })
    }
}
