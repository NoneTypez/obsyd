//! Exchange accounts (E01, ADR 0059): connecting one stores its API key, secret and passphrase in one vault record
//! and the account in the database; checking a key and reading the spot balance go through the sidecar, whose
//! private requests the core signs under its policy (Q34). The window commands come with the exchanges screen
//! (E02); these are the core functions they wrap.

mod accounts;
mod adapter;
mod adapter_balances;
mod adapter_list;
mod address_commands;
mod address_csv;
mod address_file;
mod address_pull;
mod addresses;
mod balances;
mod card;
mod commands;
pub(in crate::commands) mod deposit_networks;
mod flow;
mod holdings;
mod manage;
mod node;
mod sub;
mod venue;

pub use accounts::DbAccounts;
pub use adapter::{
    ADAPTER_SIGN_METHOD, AdapterCalls, AdapterSide, AdapterSignHandler, WithAdapters,
    adapter_sign_with, check_adapter_key_with,
};
pub use adapter_balances::balances_adapter_with;
pub use adapter_list::AdapterExchange;
pub use address_commands::{
    AddressImportCancel, AddressImportProgress, PullProgress, cancel_address_import,
    clear_deposit_addresses, forget_address_file, import_address_file, list_deposit_addresses,
    pick_address_file, pull_deposit_addresses, set_deposit_address,
};
pub use address_file::PickedAddressFile;
pub use address_pull::{PullGate, PullReport, pull_with};
pub use addresses::{AddressRefusal, DepositAddressList, SetAddressRequest, list_addresses_with};
pub use balances::{AdapterReport, ExchangeReport, exchange_name, refresh_exchanges_with};
pub(in crate::commands) use card::rights_of;
pub use card::{AccountKind, AccountRow, card_with};
pub use commands::{
    AddSubaccountRequest, ConnectExchangeRequest, ReplaceKeysRequest, add_exchange_subaccount,
    connect_exchange, disconnect_exchange, forget_exchange_account, list_exchange_accounts,
    list_exchanges, replace_exchange_keys, with_adapter_side,
};
pub use flow::{NewKeys, check_key_with, connect_with, spot_balances_with};
pub use holdings::{AccountBalances, BalanceRow, balances_with, exchange_balances};
pub use manage::{
    ConnectedExchange, ExchangeList, ExchangeRow, ExchangeStatus, connect_checked_with,
    disconnect_with, forget_with, list_with,
};
pub use node::{EXCHANGE_CALL_TIMEOUT, ExchangeNode, FoundAddress, SidecarExchanges};
pub use sub::{NewSubaccount, add_subaccount_with, replace_keys_with};
pub use venue::Venue;

use serde::Serialize;
use specta::Type;
use zeroize::Zeroizing;

/// What the person enters to connect a main account. `passphrase` only where the exchange has one (OKX, KuCoin).
#[derive(Clone, PartialEq, Eq)]
pub struct ConnectExchange {
    pub exchange: String,
    pub label: String,
    pub api_key: String,
    pub secret: Zeroizing<String>,
    pub passphrase: Option<Zeroizing<String>>,
}

impl std::fmt::Debug for ConnectExchange {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("ConnectExchange")
            .field("exchange", &self.exchange)
            .field("label", &self.label)
            .finish_non_exhaustive()
    }
}

/// What the key may do. `None`: the exchange does not say (Gate, HTX).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub struct KeyPermissions {
    pub read: bool,
    pub spot: Option<bool>,
    pub withdraw: Option<bool>,
}

/// One asset of the spot account, amounts as exact decimal text.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SpotBalance {
    pub asset: String,
    pub free: String,
    pub locked: String,
}

/// Why an exchange call did not succeed. The three of criterion 2 are `InvalidKey`, `NoPermission`, `Unreachable`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum ExchangeError {
    Locked,
    UnknownAccount,
    /// The connection is not complete: an unknown exchange, an empty field, a missing or needless passphrase.
    Invalid,
    /// This API key is already connected on the exchange (E02, Q73); nothing was stored.
    Duplicate,
    /// Another account of the exchange already has this UID (E03); nothing was stored.
    UidTaken,
    /// The exchange refused the key or its signature.
    InvalidKey,
    /// The key lacks a permission (read, at least).
    NoPermission,
    /// The exchange did not answer.
    Unreachable,
    /// Any other refusal, of the exchange or of the core's signing policy.
    Refused,
    SidecarUnavailable,
    /// The chosen file is gone, unreadable or over 1 MiB (E05).
    FileUnreadable,
    /// «Cancel» stopped the import before its end; nothing was written (E05).
    Cancelled,
    /// Another pull of addresses runs (E05).
    Busy,
    /// This exchange gives no deposit address through its API (E05).
    PullUnsupported,
}

impl ExchangeError {
    /// The word of the audit log.
    fn word(self) -> &'static str {
        match self {
            Self::Locked => "locked",
            Self::UnknownAccount => "unknown_account",
            Self::Invalid => "invalid",
            Self::Duplicate => "duplicate",
            Self::UidTaken => "uid_taken",
            Self::InvalidKey => "invalid_key",
            Self::NoPermission => "no_permission",
            Self::Unreachable => "unreachable",
            Self::Refused => "refused",
            Self::SidecarUnavailable => "no_sidecar",
            Self::FileUnreadable => "file_unreadable",
            Self::Cancelled => "cancelled",
            Self::Busy => "busy",
            Self::PullUnsupported => "pull_unsupported",
        }
    }
}

#[cfg(test)]
mod adapter_screens_tests;
#[cfg(test)]
mod adapter_tests;
#[cfg(test)]
mod address_csv_tests;
#[cfg(test)]
mod address_file_tests;
#[cfg(test)]
mod address_pull_tests;
#[cfg(test)]
mod addresses_tests;
#[cfg(test)]
mod balances_adapter_tests;
#[cfg(test)]
mod balances_funding_tests;
#[cfg(test)]
mod balances_tests;
#[cfg(test)]
mod card_tests;
#[cfg(test)]
mod manage_tests;
#[cfg(test)]
mod sub_tests;
#[cfg(test)]
mod tests;
