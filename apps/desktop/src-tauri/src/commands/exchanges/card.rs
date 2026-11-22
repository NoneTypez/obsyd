//! The card of one exchange (E03, ADR 0061): its summary and the accounts tab. A row names the account, its kind,
//! its UID, the rights of its last key check and the wallets with their own deposit address on it; never a key or a
//! vault record. Balances are `null` until exchange balances are read (E04).

use serde::Serialize;
use specta::Type;

use super::flow::from_db;
use super::manage::{ExchangeStatus, with_database};
use super::{ExchangeError, KeyPermissions};
use crate::commands::VaultHandle;
use crate::commands::wallets::UsdAmount;
use crate::db::{AccountView, ExchangeAccountsView, ExchangeKind, ExchangeOverview};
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
    /// The spot value of the account; `null` until E04.
    pub usd: Option<UsdAmount>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ExchangeCard {
    pub exchange: String,
    pub status: ExchangeStatus,
    /// `null` until E04.
    pub usd: Option<UsdAmount>,
    /// `null` until E04.
    pub updated_at: Option<String>,
    /// Wallets with their own deposit address on any account of the exchange.
    pub with_address: u32,
    pub wallet_count: u32,
    /// The main account first, then its sub-accounts in the order they were added.
    pub accounts: Vec<AccountRow>,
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
        usd: None,
    }
}

pub fn card_with(
    vault: &VaultHandle,
    exchange: &str,
) -> (Result<ExchangeCard, ExchangeError>, Vec<VaultEvent>) {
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
        let counts = ExchangeOverview::new(database.clone())
            .read()
            .map_err(from_db)?;
        let with_address = counts
            .exchanges
            .iter()
            .find(|summary| summary.exchange == exchange.as_str())
            .map_or(0, |summary| summary.with_address);
        Ok(ExchangeCard {
            exchange: exchange.as_str().to_owned(),
            status: ExchangeStatus::Ok,
            usd: None,
            updated_at: None,
            with_address,
            wallet_count: counts.wallet_count,
            accounts: accounts.into_iter().map(row).collect(),
        })
    })
}
