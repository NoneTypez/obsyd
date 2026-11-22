//! The accounts tab of an exchange card (E03, ADR 0061); the summary above it is the exchange's row of
//! `list_exchanges`, read apart so it stands while the accounts load. A row names the account, its kind, its UID,
//! the rights of its last key check and the wallets with their own deposit address on it; never a key or a vault
//! record. The value is that of the last balance read (E04, ADR 0062).

use serde::Serialize;
use specta::Type;

use super::flow::from_db;
use super::manage::with_database;
use super::{ExchangeError, KeyPermissions};
use crate::commands::VaultHandle;
use crate::commands::wallets::UsdAmount;
use crate::db::{AccountView, ExchangeAccountsView, ExchangeKind};
use crate::signer::exchange::ExchangeId;
use crate::vault::VaultEvent;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum AccountKind {
    Main,
    Sub,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AccountRow {
    pub id: String,
    pub kind: AccountKind,
    pub label: String,
    /// The UID on the exchange; `null` for a main account (Q75).
    pub uid: Option<String>,
    pub rights: KeyPermissions,
    /// Wallets with their own deposit address on this account.
    pub wallets: u32,
    /// The spot value of the account; `null` before a valued read (E04).
    pub usd: Option<UsdAmount>,
}

/// The rights as the account stores them (`read,spot,withdraw?`): a word is allowed, `?` unknown, absent refused.
pub fn rights_of(stored: &str) -> KeyPermissions {
    let words: Vec<&str> = stored.split(',').collect();
    let right = |name: &str| {
        if words.contains(&name) {
            Some(true)
        } else if words.iter().any(|w| w.strip_suffix('?') == Some(name)) {
            None
        } else {
            Some(false)
        }
    };
    KeyPermissions {
        read: words.contains(&"read"),
        spot: right("spot"),
        withdraw: right("withdraw"),
    }
}

fn row(view: AccountView) -> AccountRow {
    AccountRow {
        id: view.id,
        kind: match view.kind {
            ExchangeKind::Main => AccountKind::Main,
            ExchangeKind::Sub => AccountKind::Sub,
        },
        label: view.label,
        uid: view.external_id,
        rights: rights_of(&view.permissions),
        wallets: view.wallets,
        usd: view.usd.map(|usd| UsdAmount {
            raw: usd.raw,
            decimals: usd.decimals,
        }),
    }
}

/// The accounts of one exchange, the main one first; none is `UnknownAccount` (the card leaves for the list).
pub fn card_with(
    vault: &VaultHandle,
    exchange: &str,
) -> (Result<Vec<AccountRow>, ExchangeError>, Vec<VaultEvent>) {
    let Some(exchange) = ExchangeId::parse(exchange) else {
        return (Err(ExchangeError::Invalid), Vec::new());
    };
    with_database(vault, |_, database| {
        let accounts = ExchangeAccountsView::new(database.clone())
            .read(exchange.as_str())
            .map_err(from_db)?;
        if accounts.is_empty() {
            return Err(ExchangeError::UnknownAccount);
        }
        Ok(accounts.into_iter().map(row).collect())
    })
}
