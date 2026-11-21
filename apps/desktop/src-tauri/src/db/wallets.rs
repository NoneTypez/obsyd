//! Wallets ([[0009]] rule 1): one wallet per network in a profile, an address once per network, a pool without
//! a profile. The schema enforces the rules; this layer reports which one was broken.

use crate::vault::SecretId;

use super::error::DbError;
use super::handle::Database;
use super::ids::new_id;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WalletOrigin {
    Generated,
    Imported,
}

impl WalletOrigin {
    fn as_str(self) -> &'static str {
        match self {
            Self::Generated => "generated",
            Self::Imported => "imported",
        }
    }

    fn parse(text: &str) -> Result<Self, DbError> {
        match text {
            "generated" => Ok(Self::Generated),
            "imported" => Ok(Self::Imported),
            _ => Err(DbError::Corrupt),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewWallet {
    pub profile_id: Option<String>,
    pub chain_key: String,
    pub address: String,
    pub secret_id: SecretId,
    pub origin: WalletOrigin,
    pub label: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Wallet {
    pub id: String,
    pub profile_id: Option<String>,
    pub chain_key: String,
    pub address: String,
    pub secret_id: SecretId,
    pub origin: WalletOrigin,
    pub label: String,
}

#[derive(Debug, Clone)]
pub struct Wallets(Database);

const COLUMNS: &str = "id, profile_id, chain_key, address, secret_id, origin, label";

fn read(row: &rusqlite::Row<'_>) -> rusqlite::Result<(Wallet, String)> {
    let origin: String = row.get(5)?;
    let wallet = Wallet {
        id: row.get(0)?,
        profile_id: row.get(1)?,
        chain_key: row.get(2)?,
        address: row.get(3)?,
        secret_id: SecretId(row.get(4)?),
        origin: WalletOrigin::Generated,
        label: row.get(6)?,
    };
    Ok((wallet, origin))
}

fn finish((wallet, origin): (Wallet, String)) -> Result<Wallet, DbError> {
    Ok(Wallet {
        origin: WalletOrigin::parse(&origin)?,
        ..wallet
    })
}

impl Wallets {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    pub fn insert(&self, wallet: NewWallet) -> Result<String, DbError> {
        let id = new_id();
        self.0.with(|conn| {
            conn.execute(
                "INSERT INTO wallets (id, profile_id, chain_key, address, secret_id, origin, label) \
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                (
                    &id,
                    &wallet.profile_id,
                    &wallet.chain_key,
                    &wallet.address,
                    wallet.secret_id.0,
                    wallet.origin.as_str(),
                    &wallet.label,
                ),
            )?;
            Ok(())
        })?;
        Ok(id)
    }

    pub fn get(&self, id: &str) -> Result<Wallet, DbError> {
        let row = self.0.with(|conn| {
            Ok(conn.query_row(
                &format!("SELECT {COLUMNS} FROM wallets WHERE id = ?1"),
                [id],
                read,
            )?)
        })?;
        finish(row)
    }

    /// Gives a wallet to a profile, or (with `None`) returns it to the pool.
    pub fn assign(&self, id: &str, profile_id: Option<&str>) -> Result<(), DbError> {
        let changed = self.0.with(|conn| {
            Ok(conn.execute(
                "UPDATE wallets SET profile_id = ?2 WHERE id = ?1",
                (id, profile_id),
            )?)
        })?;
        if changed == 0 {
            Err(DbError::NotFound)
        } else {
            Ok(())
        }
    }

    /// Deletes a wallet; its balances, history and exchange addresses go with it (`ON DELETE CASCADE`). Its key
    /// record stays: the vault deletes it (W05, ADR 0046).
    pub fn delete(&self, id: &str) -> Result<(), DbError> {
        let changed = self
            .0
            .with(|conn| Ok(conn.execute("DELETE FROM wallets WHERE id = ?1", [id])?))?;
        if changed == 0 {
            Err(DbError::NotFound)
        } else {
            Ok(())
        }
    }

    fn query(&self, filter: &str, params: &[&dyn rusqlite::ToSql]) -> Result<Vec<Wallet>, DbError> {
        let rows = self.0.with(|conn| {
            let mut query = conn.prepare(&format!(
                "SELECT {COLUMNS} FROM wallets {filter} ORDER BY created_at, rowid"
            ))?;
            Ok(query
                .query_map(params, read)?
                .collect::<Result<Vec<_>, _>>()?)
        })?;
        rows.into_iter().map(finish).collect()
    }

    pub fn list(&self) -> Result<Vec<Wallet>, DbError> {
        self.query("", &[])
    }

    pub fn of_profile(&self, profile_id: &str) -> Result<Vec<Wallet>, DbError> {
        self.query("WHERE profile_id = ?1", &[&profile_id])
    }

    pub fn find(&self, chain_key: &str, address: &str) -> Result<Option<Wallet>, DbError> {
        let mut found = self.query(
            "WHERE chain_key = ?1 AND address = ?2",
            &[&chain_key, &address],
        )?;
        Ok(found.pop())
    }
}
