//! Exchange accounts (E01, ADR 0059): connecting one stores its API key, secret and passphrase in one vault record
//! and the account in the database; checking a key and reading the spot balance go through the sidecar, whose
//! private requests the core signs under its policy (Q34). The window commands come with the exchanges screen
//! (E02); these are the core functions they wrap.

mod accounts;
mod flow;
mod node;

pub use accounts::DbAccounts;
pub use flow::{check_key_with, connect_with, spot_balances_with};
pub use node::{EXCHANGE_CALL_TIMEOUT, ExchangeNode, SidecarExchanges};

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
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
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
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ExchangeError {
    Locked,
    UnknownAccount,
    /// The connection is not complete: an unknown exchange, an empty field, a missing or needless passphrase.
    Invalid,
    /// The exchange refused the key or its signature.
    InvalidKey,
    /// The key lacks a permission (read, at least).
    NoPermission,
    /// The exchange did not answer.
    Unreachable,
    /// Any other refusal, of the exchange or of the core's signing policy.
    Refused,
    SidecarUnavailable,
}

impl ExchangeError {
    /// The word of the audit log.
    fn word(self) -> &'static str {
        match self {
            Self::Locked => "locked",
            Self::UnknownAccount => "unknown_account",
            Self::Invalid => "invalid",
            Self::InvalidKey => "invalid_key",
            Self::NoPermission => "no_permission",
            Self::Unreachable => "unreachable",
            Self::Refused => "refused",
            Self::SidecarUnavailable => "no_sidecar",
        }
    }
}

#[cfg(test)]
mod tests;
