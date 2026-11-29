//! The flows of the exchanges screen (E02, ADR 0060). «Check key» is one step for the window (Q73): the core stores
//! the account, asks the exchange through the sidecar outside the vault lock, and on a refusal removes the account
//! and its vault record again. «Cancel» after a good check forgets that account; «Disconnect» removes every account
//! of the exchange. The list carries counts only: no label, no key, no record.

use serde::Serialize;
use specta::Type;

use super::adapter_list::{AdapterExchange, installed_adapters};
use super::flow::{from_db, from_vault};
use super::node::ExchangeNode;
use super::venue::Venue;
use super::{ConnectExchange, ExchangeError, KeyPermissions, check_key_with, connect_with};
use crate::commands::wallets::UsdAmount;
use crate::commands::{AppVault, VaultHandle};
use crate::db::{ActivityLog, Database, DbError, ExchangeOverview, Exchanges};
use crate::vault::{VaultError, VaultEvent, VaultState};

type Events = Vec<VaultEvent>;

/// How an exchange answers. `Down` comes with the balance refresh of exchanges (E04, Q72).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum ExchangeStatus {
    Ok,
    Down,
}

/// One connected exchange of the list. Exchanges without an account are not in it: the window knows all eight.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ExchangeRow {
    /// The ccxt id (`binance`, `okx`, …).
    pub exchange: String,
    pub accounts: u32,
    /// Wallets with their own deposit address on this exchange.
    pub with_address: u32,
    pub status: ExchangeStatus,
    /// The spot value of its accounts; `null` before a valued read (E04).
    pub usd: Option<UsdAmount>,
    /// ISO 8601 UTC of the oldest last read of its accounts; `null` before any read.
    pub updated_at: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ExchangeList {
    pub rows: Vec<ExchangeRow>,
    /// Every wallet of the vault, the «of N» of the coverage column.
    pub wallet_count: u32,
    /// The installed exchange adapters (E09b): the own exchanges the screen may offer.
    pub adapters: Vec<AdapterExchange>,
}

/// A key the exchange accepted: the new account and what the key may do.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct ConnectedExchange {
    pub id: String,
    pub rights: KeyPermissions,
}

fn open(vault: &mut AppVault) -> Result<Database, VaultError> {
    match vault.status()? {
        VaultState::Unlocked => Ok(vault.store_mut().database()),
        _ => Err(VaultError::Locked),
    }
}

/// Runs `flow` on the database of an unlocked vault, under the vault lock.
pub(super) fn with_database<T>(
    vault: &VaultHandle,
    flow: impl FnOnce(&mut AppVault, &Database) -> Result<T, ExchangeError>,
) -> (Result<T, ExchangeError>, Events) {
    let (result, events) = vault.call(|v| {
        let database = open(v)?;
        Ok(flow(v, &database))
    });
    (result.map_err(from_vault).and_then(|inner| inner), events)
}

pub fn list_with(vault: &VaultHandle) -> (Result<ExchangeList, ExchangeError>, Events) {
    with_database(vault, |_, database| {
        let counts = ExchangeOverview::new(database.clone())
            .read()
            .map_err(from_db)?;
        let rows = counts
            .exchanges
            .into_iter()
            .map(|summary| ExchangeRow {
                exchange: summary.exchange,
                accounts: summary.accounts,
                with_address: summary.with_address,
                status: if summary.down {
                    ExchangeStatus::Down
                } else {
                    ExchangeStatus::Ok
                },
                usd: summary.usd.map(|usd| UsdAmount {
                    raw: usd.raw,
                    decimals: usd.decimals,
                }),
                updated_at: summary.updated_at,
            })
            .collect();
        Ok(ExchangeList {
            rows,
            wallet_count: counts.wallet_count,
            adapters: installed_adapters(database).map_err(from_db)?,
        })
    })
}

/// The rights as the account stores them: `read,spot,withdraw`, a `?` after one the exchange does not report.
pub(super) fn rights_text(rights: KeyPermissions) -> String {
    let word = |name: &str, right: Option<bool>| match right {
        Some(true) => Some(name.to_owned()),
        Some(false) => None,
        None => Some(format!("{name}?")),
    };
    [
        word("read", Some(rights.read)),
        word("spot", rights.spot),
        word("withdraw", rights.withdraw),
    ]
    .into_iter()
    .flatten()
    .collect::<Vec<_>>()
    .join(",")
}

/// «Check key»: store, check, keep the account with its rights, or remove it again on any refusal.
pub fn connect_checked_with(
    vault: &VaultHandle,
    node: &dyn ExchangeNode,
    request: ConnectExchange,
) -> (Result<ConnectedExchange, ExchangeError>, Events) {
    let (stored, events) = connect_with(vault, request);
    settle(vault, node, stored, events)
}

/// Checks the key of an account just stored and keeps it with its rights, or removes it with its record (Q73).
pub(super) fn settle(
    vault: &VaultHandle,
    node: &dyn ExchangeNode,
    stored: Result<String, ExchangeError>,
    mut events: Events,
) -> (Result<ConnectedExchange, ExchangeError>, Events) {
    let id = match stored {
        Ok(id) => id,
        Err(error) => return (Err(error), events),
    };
    let (checked, more) = check_key_with(vault, node, &id);
    events.extend(more);
    let (result, more) = with_database(vault, |v, database| match checked {
        Ok(rights) => {
            Exchanges::new(database.clone())
                .set_permissions(&id, &rights_text(rights))
                .map_err(from_db)?;
            Ok(ConnectedExchange {
                id: id.clone(),
                rights,
            })
        }
        Err(refusal) => {
            let exchange = exchange_of(database, &id)?;
            remove(v, database, std::slice::from_ref(&id), "remove", &exchange)?;
            Err(refusal)
        }
    });
    events.extend(more);
    (result, events)
}

pub(super) fn exchange_of(database: &Database, id: &str) -> Result<String, ExchangeError> {
    Exchanges::new(database.clone())
        .signing_account(id)
        .map_err(from_db)?
        .map(|(exchange, _)| exchange)
        .ok_or(ExchangeError::UnknownAccount)
}

/// Deletes the accounts, then their vault records, and writes one audit line; one transaction.
fn remove(
    vault: &mut AppVault,
    database: &Database,
    ids: &[String],
    action: &str,
    exchange: &str,
) -> Result<(), ExchangeError> {
    let batch = database.begin_batch().map_err(from_db)?;
    let exchanges = Exchanges::new(database.clone());
    for id in ids {
        let secret = exchanges.delete_account(id).map_err(|error| match error {
            DbError::NotFound => ExchangeError::UnknownAccount,
            other => from_db(other),
        })?;
        if let Some(secret) = secret {
            vault.delete_secret(secret).map_err(from_vault)?;
        }
    }
    let details = format!("exchange={exchange}; count={}", ids.len());
    ActivityLog::new(database.clone())
        .append("exchanges", action, &details)
        .map_err(from_db)?;
    batch.commit().map_err(from_db)
}

/// «Cancel» after a good check: the account just connected goes again, with its record.
pub fn forget_with(vault: &VaultHandle, id: &str) -> (Result<(), ExchangeError>, Events) {
    with_database(vault, |v, database| {
        let exchange = exchange_of(database, id)?;
        remove(v, database, &[id.to_owned()], "remove", &exchange)
    })
}

/// «Disconnect»: every account of the exchange, sub-accounts first, with their records and deposit addresses.
pub fn disconnect_with(vault: &VaultHandle, exchange: &str) -> (Result<(), ExchangeError>, Events) {
    let Some(exchange) = Venue::parse(exchange) else {
        return (Err(ExchangeError::Invalid), Vec::new());
    };
    with_database(vault, |v, database| {
        let ids: Vec<String> = Exchanges::new(database.clone())
            .accounts_of(exchange.as_str())
            .map_err(from_db)?
            .into_iter()
            .map(|account| account.id)
            .collect();
        if ids.is_empty() {
            return Err(ExchangeError::UnknownAccount);
        }
        remove(v, database, &ids, "disconnect", exchange.as_str())
    })
}
