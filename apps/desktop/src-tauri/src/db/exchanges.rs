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

    /// The stored word; the schema allows only these two.
    pub(super) fn from_stored(text: &str) -> Self {
        if text == "main" {
            Self::Main
        } else {
            Self::Sub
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

/// An account of one exchange with its vault record, for removing or comparing keys (E02).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StoredAccount {
    pub id: String,
    pub secret_id: Option<SecretId>,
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

    /// The accounts of one exchange, sub-accounts first: a main account goes only after its sub-accounts.
    pub fn accounts_of(&self, exchange: &str) -> Result<Vec<StoredAccount>, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare(
                "SELECT id, secret_id FROM exchange_accounts WHERE exchange = ?1 \
                 ORDER BY kind = 'main', created_at, rowid",
            )?;
            let rows = query.query_map([exchange], |row| {
                Ok(StoredAccount {
                    id: row.get(0)?,
                    secret_id: row.get::<_, Option<u32>>(1)?.map(SecretId),
                })
            })?;
            Ok(rows.collect::<Result<_, _>>()?)
        })
    }

    /// The own exchanges (E09b) that have an account: `adapter:<key>` once each, by name.
    pub fn adapter_exchanges(&self) -> Result<Vec<String>, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare(
                "SELECT DISTINCT exchange FROM exchange_accounts \
                 WHERE exchange LIKE 'adapter:%' ORDER BY exchange",
            )?;
            let rows = query.query_map([], |row| row.get(0))?;
            Ok(rows.collect::<Result<_, _>>()?)
        })
    }

    /// The main account of an exchange (E03), the parent of its sub-accounts.
    pub fn main_of(&self, exchange: &str) -> Result<Option<String>, DbError> {
        self.0.with(|conn| {
            match conn.query_row(
                "SELECT id FROM exchange_accounts WHERE exchange = ?1 AND kind = 'main' \
                 ORDER BY created_at, rowid LIMIT 1",
                [exchange],
                |row| row.get(0),
            ) {
                Ok(id) => Ok(Some(id)),
                Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
                Err(error) => Err(error.into()),
            }
        })
    }

    /// Whether an account of the exchange already has this UID (E03): a UID is unique within its exchange.
    pub fn uid_taken(&self, exchange: &str, uid: &str) -> Result<bool, DbError> {
        self.0.with(|conn| {
            Ok(conn.query_row(
                "SELECT EXISTS (SELECT 1 FROM exchange_accounts WHERE exchange = ?1 AND external_id = ?2)",
                [exchange, uid],
                |row| row.get(0),
            )?)
        })
    }

    /// Points an account at another vault record and returns the one it had (E03, «Change keys»): the caller
    /// deletes whichever record is no longer used, in the same transaction.
    pub fn set_secret(&self, id: &str, secret: SecretId) -> Result<Option<SecretId>, DbError> {
        self.0.with(|conn| {
            let old = match conn.query_row(
                "SELECT secret_id FROM exchange_accounts WHERE id = ?1",
                [id],
                |row| row.get::<_, Option<u32>>(0),
            ) {
                Ok(old) => old.map(SecretId),
                Err(rusqlite::Error::QueryReturnedNoRows) => return Err(DbError::NotFound),
                Err(error) => return Err(error.into()),
            };
            conn.execute(
                "UPDATE exchange_accounts SET secret_id = ?2 WHERE id = ?1",
                (id, secret.0),
            )?;
            Ok(old)
        })
    }

    /// The rights the last key check found (E02): words `read`, `spot`, `withdraw`, a `?` after one the exchange
    /// does not report.
    pub fn set_permissions(&self, id: &str, permissions: &str) -> Result<(), DbError> {
        self.0.with(|conn| {
            let changed = conn.execute(
                "UPDATE exchange_accounts SET permissions = ?2 WHERE id = ?1",
                [id, permissions],
            )?;
            if changed == 0 {
                return Err(DbError::NotFound);
            }
            Ok(())
        })
    }

    /// Deletes one account (its deposit addresses go with it) and returns its vault record for the caller to
    /// delete in the same transaction.
    pub fn delete_account(&self, id: &str) -> Result<Option<SecretId>, DbError> {
        self.0.with(|conn| {
            let secret = match conn.query_row(
                "SELECT secret_id FROM exchange_accounts WHERE id = ?1",
                [id],
                |row| row.get::<_, Option<u32>>(0),
            ) {
                Ok(secret) => secret.map(SecretId),
                Err(rusqlite::Error::QueryReturnedNoRows) => return Err(DbError::NotFound),
                Err(error) => return Err(error.into()),
            };
            conn.execute("DELETE FROM exchange_accounts WHERE id = ?1", [id])?;
            Ok(secret)
        })
    }

    pub fn set_deposit_address(&self, deposit: NewDepositAddress) -> Result<String, DbError> {
        let id = new_id();
        self.0.with(|conn| {
            conn.execute(
                "INSERT INTO wallet_exchange_addresses \
                     (id, wallet_id, exchange_account_id, network, address, memo, source) \
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'manual')",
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
                 FROM wallet_exchange_addresses WHERE wallet_id = ?1 AND address IS NOT NULL ORDER BY created_at, rowid",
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
