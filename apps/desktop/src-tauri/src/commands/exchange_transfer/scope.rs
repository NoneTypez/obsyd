//! What a transfer acts on, read from the stored data: the exchange and its accounts, the paying account, the
//! wallets, their deposit addresses there, and the networks an exchange and the core have in common.

use super::{ExchangeTransferError as Error, TransferDirection, TransferScope};
use crate::commands::VaultHandle;
use crate::commands::evm_data::tokens_of;
use crate::commands::exchanges::deposit_networks::{DEPOSIT_NETWORKS, named_networks};
use crate::commands::spot::math::{Amount, zero};
use crate::db::{
    AccountView, Database, DbError, DepositAddresses, DepositRow, ExchangeAccountsView, Wallet,
    Wallets,
};
use crate::signer::exchange::ExchangeId;
use crate::vault::{VaultError, VaultEvent, VaultState};

pub(super) type Events = Vec<VaultEvent>;

/// The most decimals an amount may be typed with (the prototype's precision of ETH and BTC).
const MAX_DECIMALS: u32 = 8;

/// What a native coin keeps for gas when the whole balance goes ([[0020]]; BNB as ETH, Q80).
const RESERVES: [(&str, &str); 7] = [
    ("ETH", "0.002"),
    ("BNB", "0.002"),
    ("SOL", "0.01"),
    ("BTC", "0.0001"),
    ("TON", "0.1"),
    ("SUI", "0.05"),
    ("ATOM", "0.01"),
];

/// The database of an unlocked vault.
pub(super) fn open(vault: &VaultHandle, events: &mut Events) -> Result<Database, Error> {
    let (result, more) = vault.call(|v| match v.status()? {
        VaultState::Unlocked => Ok(v.store_mut().database()),
        _ => Err(VaultError::Locked),
    });
    events.extend(more);
    result.map_err(|_| Error::Locked)
}

pub(super) fn from_db(error: DbError) -> Error {
    match error {
        DbError::Closed => Error::Locked,
        _ => Error::Storage,
    }
}

/// A network of the core an exchange pays in and takes deposits in.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct Network {
    pub key: String,
    pub name: String,
    /// The family of its addresses: the chain key of the wallets that live in it.
    pub family: String,
    /// The native coin.
    pub coin: &'static str,
    /// The unified network code of ccxt.
    pub code: &'static str,
}

/// The networks of transfers, in the order of the core.
pub(super) fn networks() -> Vec<Network> {
    named_networks()
        .into_iter()
        .zip(DEPOSIT_NETWORKS.iter())
        .map(|((key, name, family), network)| Network {
            key,
            name,
            family,
            coin: network.coin,
            code: network.code,
        })
        .collect()
}

impl Network {
    /// The decimals an amount of `asset` may be typed with here; none when the network has no such asset
    /// (its coin, or a token of the core's list).
    pub fn decimals_of(&self, asset: &str) -> Option<u32> {
        if asset == self.coin {
            return Some(MAX_DECIMALS);
        }
        tokens_of(&self.key)
            .iter()
            .find(|token| token.symbol == asset)
            .map(|token| token.decimals.min(MAX_DECIMALS))
    }

    /// What a wallet keeps when the whole balance of `asset` goes: gas for the native coin, nothing for a token.
    pub fn reserve_of(&self, asset: &str) -> Amount {
        RESERVES
            .iter()
            .find(|(coin, _)| *coin == asset && asset == self.coin)
            .and_then(|(_, reserve)| crate::db::decimal::parse_decimal_text(reserve))
            .unwrap_or_else(zero)
    }
}

/// A token of a transfer: an asset in a network, and what the source holds of it when there is one source.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct TokenOption {
    pub asset: String,
    pub network: Network,
    pub decimals: u32,
    pub available: Option<Amount>,
}

impl TokenOption {
    pub fn key(&self) -> String {
        format!("{}@{}", self.asset, self.network.key)
    }
}

pub(super) struct Scope {
    pub database: Database,
    pub direction: TransferDirection,
    pub exchange: ExchangeId,
    pub accounts: Vec<AccountView>,
    /// The paying account of a withdrawal (the main one unless the request names another).
    pub account: AccountView,
    pub wallets: Vec<Wallet>,
    /// The deposit addresses of the exchange's accounts.
    pub bindings: Vec<DepositRow>,
}

fn wallets_of(
    database: &Database,
    request: &TransferScope,
    bindings: &[DepositRow],
) -> Result<Vec<Wallet>, Error> {
    let mut ids: Vec<&str> = Vec::new();
    match &request.wallet_ids {
        Some(chosen) => ids.extend(chosen.iter().map(String::as_str)),
        // No choice: every wallet with its own deposit address on the exchange.
        None => ids.extend(
            bindings
                .iter()
                .filter(|row| row.address.is_some())
                .map(|row| row.wallet_id.as_str()),
        ),
    }
    let mut seen: Vec<&str> = Vec::new();
    ids.retain(|id| {
        let new = !seen.contains(id);
        seen.push(id);
        new
    });
    let wallets = Wallets::new(database.clone());
    ids.into_iter()
        .map(|id| match wallets.get(id) {
            Err(DbError::NotFound) => Err(Error::UnknownWallet),
            other => other.map_err(from_db),
        })
        .collect()
}

pub(super) fn read(database: &Database, request: &TransferScope) -> Result<Scope, Error> {
    let exchange = ExchangeId::parse(&request.exchange).ok_or(Error::UnknownExchange)?;
    let accounts = ExchangeAccountsView::new(database.clone())
        .read(exchange.as_str())
        .map_err(from_db)?;
    let account = match &request.account_id {
        Some(id) => accounts.iter().find(|account| &account.id == id),
        None => accounts.first(),
    }
    .cloned()
    .ok_or(Error::UnknownAccount)?;
    let bindings = DepositAddresses::new(database.clone())
        .list(exchange.as_str())
        .map_err(from_db)?;
    Ok(Scope {
        wallets: wallets_of(database, request, &bindings)?,
        database: database.clone(),
        direction: request.direction,
        exchange,
        accounts,
        account,
        bindings,
    })
}
