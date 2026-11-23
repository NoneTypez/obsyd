//! The deposit addresses tab of an exchange card (E05, ADR 0063). A row binds a wallet to an account of the
//! exchange in one network; the core checks an address against the network of its binding (`signer::deposit`),
//! refuses one bound to another wallet and names that wallet (Product/05 rule 6: a shared address is never used),
//! and clearing keeps the binding. The audit log gets the exchange, the network and counts; never an address.

use serde::{Deserialize, Serialize};
use specta::Type;

use super::deposit_networks::{deposit_network, named_networks};
use super::flow::from_db;
use super::manage::with_database;
use super::{AccountKind, ExchangeError};
use crate::commands::VaultHandle;
use crate::db::{
    ActivityLog, AddressSource as StoredSource, Binding, Database, DbError, DepositAddresses,
    DepositRow, ExchangeAccountsView, ExchangeKind, NewAddress, Wallets,
};
use crate::signer::deposit::{deposit_address, family_of};
use crate::signer::exchange::ExchangeId;
use crate::vault::VaultEvent;

/// The longest memo or tag the core keeps.
const MEMO_MAX: usize = 64;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum AddressSource {
    Manual,
    Csv,
    Api,
}

impl From<StoredSource> for AddressSource {
    fn from(source: StoredSource) -> Self {
        match source {
            StoredSource::Manual => Self::Manual,
            StoredSource::Csv => Self::Csv,
            StoredSource::Api => Self::Api,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DepositAddressRow {
    pub id: String,
    pub wallet_id: String,
    /// The label of the wallet; empty when it has none (the window then shows its address).
    pub wallet: String,
    pub wallet_address: String,
    /// The `wallets.chain_key` of the wallet.
    pub chain: String,
    pub account_id: String,
    pub account: String,
    pub network: String,
    pub network_name: String,
    /// `null`: the wallet waits for an address and is skipped in deposits.
    pub address: Option<String>,
    pub memo: Option<String>,
    pub source: Option<AddressSource>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct WalletChoice {
    pub id: String,
    pub label: String,
    pub address: String,
    pub chain: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AccountChoice {
    pub id: String,
    pub label: String,
    pub kind: AccountKind,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NetworkChoice {
    pub key: String,
    pub name: String,
    /// The `wallets.chain_key` of the wallets this network takes.
    pub family: String,
}

/// The tab and the choices of the address dialog.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DepositAddressList {
    pub rows: Vec<DepositAddressRow>,
    pub wallets: Vec<WalletChoice>,
    pub accounts: Vec<AccountChoice>,
    pub networks: Vec<NetworkChoice>,
}

/// What the person entered in the address dialog.
#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SetAddressRequest {
    pub wallet_id: String,
    pub account_id: String,
    pub network: String,
    pub address: String,
    pub memo: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum AddressError {
    Locked,
    /// Not an exchange of the core.
    Invalid,
    UnknownWallet,
    /// Not an account of this exchange.
    UnknownAccount,
    /// A network exchanges do not take, or not one of the wallet's family.
    Network,
    /// Not an address of the network.
    Format,
    /// A memo longer than 64 characters or with control characters.
    Memo,
    /// Bound to another wallet; `wallet` names it.
    Taken,
    Refused,
}

/// Why an address was not stored; `wallet` names the owner of a taken address (`ex.ae.dup`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct AddressRefusal {
    pub reason: AddressError,
    pub wallet: Option<String>,
}

impl From<AddressError> for AddressRefusal {
    fn from(reason: AddressError) -> Self {
        Self {
            reason,
            wallet: None,
        }
    }
}

type Events = Vec<VaultEvent>;

fn network_name(key: &str, networks: &[NetworkChoice]) -> String {
    networks
        .iter()
        .find(|network| network.key == key)
        .map_or_else(|| key.to_owned(), |network| network.name.clone())
}

fn networks() -> Vec<NetworkChoice> {
    named_networks()
        .into_iter()
        .map(|(key, name, family)| NetworkChoice { key, name, family })
        .collect()
}

fn row(stored: DepositRow, networks: &[NetworkChoice]) -> DepositAddressRow {
    DepositAddressRow {
        network_name: network_name(&stored.network, networks),
        id: stored.id,
        wallet_id: stored.wallet_id,
        wallet: stored.wallet_label,
        wallet_address: stored.wallet_address,
        chain: stored.wallet_chain,
        account_id: stored.account_id,
        account: stored.account_label,
        network: stored.network,
        address: stored.address,
        memo: stored.memo,
        source: stored.source.map(AddressSource::from),
    }
}

fn read_list(database: &Database, exchange: ExchangeId) -> Result<DepositAddressList, DbError> {
    let networks = networks();
    let rows = DepositAddresses::new(database.clone()).list(exchange.as_str())?;
    let accounts = ExchangeAccountsView::new(database.clone()).read(exchange.as_str())?;
    let wallets = Wallets::new(database.clone()).list()?;
    Ok(DepositAddressList {
        rows: rows
            .into_iter()
            .map(|stored| row(stored, &networks))
            .collect(),
        wallets: wallets
            .into_iter()
            .map(|w| WalletChoice {
                id: w.id,
                label: w.label,
                address: w.address,
                chain: w.chain_key,
            })
            .collect(),
        accounts: accounts
            .into_iter()
            .map(|a| AccountChoice {
                id: a.id,
                label: a.label,
                kind: match a.kind {
                    ExchangeKind::Main => AccountKind::Main,
                    ExchangeKind::Sub => AccountKind::Sub,
                },
            })
            .collect(),
        networks,
    })
}

pub fn list_addresses_with(
    vault: &VaultHandle,
    exchange: &str,
) -> (Result<DepositAddressList, ExchangeError>, Events) {
    let Some(exchange) = ExchangeId::parse(exchange) else {
        return (Err(ExchangeError::Invalid), Vec::new());
    };
    with_database(vault, |_, database| {
        read_list(database, exchange).map_err(from_db)
    })
}

/// The memo as stored: trimmed, empty is none.
pub(super) fn memo_of(memo: Option<&str>) -> Result<Option<String>, AddressError> {
    let memo = memo.map(str::trim).filter(|memo| !memo.is_empty());
    match memo {
        Some(memo) if memo.chars().count() > MEMO_MAX || memo.chars().any(char::is_control) => {
            Err(AddressError::Memo)
        }
        memo => Ok(memo.map(str::to_owned)),
    }
}

/// An exchange takes deposits in `network`, and it is a network of wallets of `chain`.
pub(super) fn network_fits(network: &str, chain: &str) -> bool {
    deposit_network(network).is_some() && family_of(network) == Some(chain)
}

/// The address in the stored form of `network`, when the network fits a wallet of `chain`.
pub(super) fn checked_address(
    network: &str,
    chain: &str,
    text: &str,
) -> Result<String, AddressError> {
    if !network_fits(network, chain) {
        return Err(AddressError::Network);
    }
    deposit_address(network, text).map_err(|_| AddressError::Format)
}

/// The name a refusal gives the owner of a taken address: its label, else its address.
pub(super) fn owner_name(database: &Database, network: &str, address: &str) -> Option<String> {
    let owner = DepositAddresses::new(database.clone())
        .owner_of(network, address)
        .ok()??;
    let wallet = Wallets::new(database.clone()).get(&owner).ok()?;
    Some(if wallet.label.is_empty() {
        wallet.address
    } else {
        wallet.label
    })
}

fn account_of(database: &Database, exchange: ExchangeId, id: &str) -> Result<(), AddressRefusal> {
    let accounts = ExchangeAccountsView::new(database.clone())
        .read(exchange.as_str())
        .map_err(|_| AddressError::Refused)?;
    if accounts.iter().any(|account| account.id == id) {
        Ok(())
    } else {
        Err(AddressError::UnknownAccount.into())
    }
}

fn store(
    database: &Database,
    exchange: ExchangeId,
    request: &SetAddressRequest,
) -> Result<String, AddressRefusal> {
    account_of(database, exchange, &request.account_id)?;
    let wallet = match Wallets::new(database.clone()).get(&request.wallet_id) {
        Ok(wallet) => wallet,
        Err(DbError::NotFound) => return Err(AddressError::UnknownWallet.into()),
        Err(_) => return Err(AddressError::Refused.into()),
    };
    let address = checked_address(&request.network, &wallet.chain_key, &request.address)?;
    let memo = memo_of(request.memo.as_deref())?;
    let binding = Binding {
        wallet_id: wallet.id,
        account_id: request.account_id.clone(),
        network: request.network.clone(),
    };
    let new = NewAddress {
        address: address.clone(),
        memo,
        source: StoredSource::Manual,
    };
    let batch = database.begin_batch().map_err(|_| AddressError::Refused)?;
    let id = match DepositAddresses::new(database.clone()).set(&binding, &new) {
        Ok(id) => id,
        Err(DbError::Violation(_)) => {
            drop(batch);
            let wallet = owner_name(database, &request.network, &address);
            return Err(AddressRefusal {
                reason: AddressError::Taken,
                wallet,
            });
        }
        Err(_) => return Err(AddressError::Refused.into()),
    };
    let details = format!(
        "exchange={}; network={}; source=manual",
        exchange.as_str(),
        request.network
    );
    ActivityLog::new(database.clone())
        .append("exchanges", "address_set", &details)
        .map_err(|_| AddressError::Refused)?;
    batch.commit().map_err(|_| AddressError::Refused)?;
    Ok(id)
}

pub fn set_address_with(
    vault: &VaultHandle,
    exchange: &str,
    request: SetAddressRequest,
) -> (Result<String, AddressRefusal>, Events) {
    let Some(exchange) = ExchangeId::parse(exchange) else {
        return (Err(AddressError::Invalid.into()), Vec::new());
    };
    let (result, events) =
        with_database(vault, |_, database| Ok(store(database, exchange, &request)));
    let result = match result {
        Ok(inner) => inner,
        Err(ExchangeError::Locked) => Err(AddressError::Locked.into()),
        Err(_) => Err(AddressError::Refused.into()),
    };
    (result, events)
}

pub fn clear_addresses_with(
    vault: &VaultHandle,
    exchange: &str,
    ids: Vec<String>,
) -> (Result<u32, ExchangeError>, Events) {
    let Some(exchange) = ExchangeId::parse(exchange) else {
        return (Err(ExchangeError::Invalid), Vec::new());
    };
    with_database(vault, |_, database| {
        let batch = database.begin_batch().map_err(from_db)?;
        let cleared = DepositAddresses::new(database.clone())
            .clear(exchange.as_str(), &ids)
            .map_err(from_db)?;
        let details = format!("exchange={}; count={cleared}", exchange.as_str());
        ActivityLog::new(database.clone())
            .append("exchanges", "address_clear", &details)
            .map_err(from_db)?;
        batch.commit().map_err(from_db)?;
        Ok(u32::try_from(cleared).unwrap_or(u32::MAX))
    })
}
