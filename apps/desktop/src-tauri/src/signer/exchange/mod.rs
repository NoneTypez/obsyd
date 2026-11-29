//! Signing of exchange requests for the sidecar (T00f, ADR 0028, Q02 option A). The sidecar sends the request as
//! ccxt built it, with placeholders where the credentials go; the core builds the string to sign from the request
//! itself, has the vault compute the HMAC and fills the placeholders. The HMAC secret never leaves the vault.

pub mod adapter;
mod fields;
mod handler;
mod networks;
mod order;
mod policy;
mod schemes;
mod stamp;
mod transfer;
mod withdraw;

use std::collections::BTreeMap;
use std::fmt;

use serde::{Deserialize, Serialize};

use crate::vault::{Clock, SecretBytes, SecretId, SecretStore, Vault, VaultError};

pub use handler::{METHOD as SIGN_METHOD, SigningHandler};
pub use networks::{knows_network, names_network};
pub use order::{Decimal, OrderAmount, OrderKind, OrderSpec, Side, exchange_symbol};
pub use policy::{Operation, SigningPolicy, WINDOW_MS as SIGNING_WINDOW_MS};
pub use transfer::{TransferSpec, has_transfers};
pub use withdraw::{WithdrawSpec, has_withdrawals, takes_client_id};

/// Placeholders of protocol v1: the sidecar gives them to ccxt instead of the credentials.
pub const PLACEHOLDER_API_KEY: &str = "OBSYD_API_KEY";
pub const PLACEHOLDER_PASSPHRASE: &str = "OBSYD_PASSPHRASE";
pub const PLACEHOLDER_SIGNATURE: &str = "OBSYD_SIGNATURE";
const PLACEHOLDER_UNUSED: &str = "OBSYD_UNUSED";
const PLACEHOLDERS: [&str; 4] = [
    PLACEHOLDER_API_KEY,
    PLACEHOLDER_PASSPHRASE,
    PLACEHOLDER_SIGNATURE,
    PLACEHOLDER_UNUSED,
];

/// The exchanges whose scheme the core knows. A new exchange is a variant, a scheme in `schemes.rs` and vectors.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ExchangeId {
    Binance,
    Bybit,
    Okx,
    Kucoin,
    Gate,
    Mexc,
    Bingx,
    Htx,
}

impl ExchangeId {
    /// The exchanges of v1 in the order of the reference (E01, ADR 0059).
    pub const ALL: [Self; 8] = [
        Self::Binance,
        Self::Bybit,
        Self::Okx,
        Self::Kucoin,
        Self::Gate,
        Self::Mexc,
        Self::Bingx,
        Self::Htx,
    ];

    /// The id of ccxt (`binance`, `bybit`, `okx`, `kucoin`, `gate`, `mexc`, `bingx`, `htx`).
    pub fn parse(text: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|id| id.as_str() == text)
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Binance => "binance",
            Self::Bybit => "bybit",
            Self::Okx => "okx",
            Self::Kucoin => "kucoin",
            Self::Gate => "gate",
            Self::Mexc => "mexc",
            Self::Bingx => "bingx",
            Self::Htx => "htx",
        }
    }
}

/// A request as it goes over the wire, with placeholders (from the sidecar) or filled (to the sidecar).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WireRequest {
    pub method: String,
    pub url: String,
    #[serde(default)]
    pub headers: BTreeMap<String, String>,
    #[serde(default)]
    pub body: Option<String>,
}

/// What the core returns: the same request with every placeholder filled.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct SignedRequest {
    pub url: String,
    pub headers: BTreeMap<String, String>,
    pub body: Option<String>,
}

/// An exchange account as the signer finds it: its exchange and its vault record (API key, secret, passphrase).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct AccountKeys {
    pub exchange: ExchangeId,
    pub secret: SecretId,
}

/// What a scheme signs with: the API key read from the record (public: it travels in a header or the query)
/// and the id of the record, through which the vault computes every HMAC.
pub(super) struct SigningKeys {
    pub api_key: String,
    pub secret: SecretId,
}

/// Where the core finds an account: the database of the application (E01), memory in tests.
pub trait CredentialSource {
    fn keys(&self, account: &str) -> Option<AccountKeys>;
}

/// The operations of the vault the signer needs. The vault keeps the secret; only signatures come back.
pub trait ExchangeVault {
    fn exchange_api_key(&mut self, id: SecretId) -> Result<String, VaultError>;
    fn exchange_mac(&mut self, id: SecretId, message: &[u8]) -> Result<[u8; 32], VaultError>;
    fn exchange_mac_sha512(&mut self, id: SecretId, message: &[u8])
    -> Result<[u8; 64], VaultError>;
    fn exchange_passphrase(&mut self, id: SecretId) -> Result<Option<SecretBytes>, VaultError>;
    fn exchange_passphrase_mac(&mut self, id: SecretId) -> Result<Option<[u8; 32]>, VaultError>;
}

impl<S: SecretStore, C: Clock> ExchangeVault for Vault<S, C> {
    fn exchange_api_key(&mut self, id: SecretId) -> Result<String, VaultError> {
        Vault::exchange_api_key(self, id)
    }

    fn exchange_mac(&mut self, id: SecretId, message: &[u8]) -> Result<[u8; 32], VaultError> {
        Vault::exchange_mac(self, id, message)
    }

    fn exchange_mac_sha512(
        &mut self,
        id: SecretId,
        message: &[u8],
    ) -> Result<[u8; 64], VaultError> {
        Vault::exchange_mac_sha512(self, id, message)
    }

    fn exchange_passphrase(&mut self, id: SecretId) -> Result<Option<SecretBytes>, VaultError> {
        Vault::exchange_passphrase(self, id)
    }

    fn exchange_passphrase_mac(&mut self, id: SecretId) -> Result<Option<[u8; 32]>, VaultError> {
        Vault::exchange_passphrase_mac(self, id)
    }
}

/// Why a request was not signed. No variant carries a value of the request or a key.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SignError {
    Locked,
    UnknownAccount,
    ExchangeMismatch,
    MalformedRequest,
    SigningFailed,
    /// The request goes to a host that is not the exchange's (Q34).
    HostNotAllowed,
    /// The time of the request is outside the signing window of the core's clock (Q34).
    StaleTimestamp,
    /// Not a read of v1: orders, withdrawals and transfers need a permitted run (Q34, ADR 0006).
    OperationNotAllowed,
    /// No such run goes on here, or the account is not one of its accounts (E07).
    RunNotAllowed,
    /// The run has stopped at a limit or ended.
    RunStopped,
    /// The order is not one the run permits, or it was signed already.
    OrderMismatch,
    /// The withdrawal is not one the run permits, or it was signed already.
    WithdrawalMismatch,
    /// A transfer between the accounts of the account that the run does not permit (E10).
    TransferMismatch,
}

impl fmt::Display for SignError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::Locked => "the vault is locked",
            Self::UnknownAccount => "there is no such exchange account",
            Self::ExchangeMismatch => "the account belongs to another exchange",
            Self::MalformedRequest => "the request does not follow the signing scheme",
            Self::SigningFailed => "the request could not be signed",
            Self::HostNotAllowed => "the request does not go to a host of the exchange",
            Self::StaleTimestamp => "the time of the request is outside the signing window",
            Self::OperationNotAllowed => "the operation is not allowed outside a run",
            Self::RunNotAllowed => "the run does not allow this account",
            Self::RunStopped => "the run has stopped",
            Self::OrderMismatch => "the order is not one the run permits",
            Self::WithdrawalMismatch => "the withdrawal is not one the run permits",
            Self::TransferMismatch => "the transfer is not one the run permits",
        })
    }
}

impl std::error::Error for SignError {}

impl From<VaultError> for SignError {
    fn from(error: VaultError) -> Self {
        match error {
            VaultError::Locked => Self::Locked,
            _ => Self::SigningFailed,
        }
    }
}

/// Who decides whether a write may be signed: the runs of the application (E07, E06). Admitting counts the order
/// or the withdrawal, so each is signed at most once.
pub trait RunGate {
    fn admit(
        &self,
        run: &str,
        account: &str,
        exchange: ExchangeId,
        order: &OrderSpec,
        now_ms: u64,
    ) -> Result<(), SignError>;

    fn admit_withdrawal(
        &self,
        run: &str,
        account: &str,
        exchange: ExchangeId,
        withdrawal: &WithdrawSpec,
        now_ms: u64,
    ) -> Result<(), SignError>;

    /// A transfer from the trading account to the funding account of `account` (E10): only before a withdrawal
    /// of the run that it tops up.
    fn admit_transfer(
        &self,
        run: &str,
        account: &str,
        exchange: ExchangeId,
        transfer: &TransferSpec,
        now_ms: u64,
    ) -> Result<(), SignError>;
}

/// A request the sidecar sends inside a run: the run and its gate.
pub struct RunCall<'a> {
    pub run: &'a str,
    pub gate: &'a dyn RunGate,
}

/// Signs `request` for `account` on `exchange` and returns it with every placeholder filled, once `policy`
/// allows it at `now_ms` (the core's clock). Reads only: an order or a withdrawal needs a run (`sign_in_run`).
pub fn sign_request(
    accounts: &impl CredentialSource,
    vault: &mut impl ExchangeVault,
    policy: &SigningPolicy,
    now_ms: u64,
    account: &str,
    exchange: ExchangeId,
    request: WireRequest,
) -> Result<SignedRequest, SignError> {
    let keys = account_keys(accounts, account, exchange)?;
    match policy.check(exchange, &request, now_ms)? {
        Operation::Read => sign_with(vault, keys, exchange, request),
        Operation::Order(_) | Operation::Withdraw(_) | Operation::Transfer(_) => {
            Err(SignError::OperationNotAllowed)
        }
    }
}

/// Signs a request of a run: a read as `sign_request` does, an order or a withdrawal only once `call.gate` admits
/// what the core read from the request.
pub fn sign_in_run(
    accounts: &impl CredentialSource,
    vault: &mut impl ExchangeVault,
    policy: &SigningPolicy,
    now_ms: u64,
    (account, exchange): (&str, ExchangeId),
    request: WireRequest,
    call: &RunCall<'_>,
) -> Result<SignedRequest, SignError> {
    let keys = account_keys(accounts, account, exchange)?;
    match policy.check(exchange, &request, now_ms)? {
        Operation::Read => {}
        Operation::Order(order) => {
            call.gate
                .admit(call.run, account, exchange, &order, now_ms)?;
        }
        Operation::Withdraw(withdrawal) => {
            call.gate
                .admit_withdrawal(call.run, account, exchange, &withdrawal, now_ms)?;
        }
        Operation::Transfer(transfer) => {
            call.gate
                .admit_transfer(call.run, account, exchange, &transfer, now_ms)?;
        }
    }
    sign_with(vault, keys, exchange, request)
}

fn account_keys(
    accounts: &impl CredentialSource,
    account: &str,
    exchange: ExchangeId,
) -> Result<AccountKeys, SignError> {
    let keys = accounts.keys(account).ok_or(SignError::UnknownAccount)?;
    if keys.exchange != exchange {
        return Err(SignError::ExchangeMismatch);
    }
    Ok(keys)
}

fn sign_with(
    vault: &mut impl ExchangeVault,
    keys: AccountKeys,
    exchange: ExchangeId,
    request: WireRequest,
) -> Result<SignedRequest, SignError> {
    let keys = SigningKeys {
        api_key: vault.exchange_api_key(keys.secret)?,
        secret: keys.secret,
    };
    let signed = schemes::sign(exchange, &keys, vault, request)?;
    if has_placeholder(&signed) {
        return Err(SignError::MalformedRequest);
    }
    Ok(signed)
}

fn has_placeholder(request: &SignedRequest) -> bool {
    let texts = [request.url.as_str(), request.body.as_deref().unwrap_or("")];
    texts
        .into_iter()
        .chain(request.headers.values().map(String::as_str))
        .any(|text| PLACEHOLDERS.iter().any(|p| text.contains(p)))
}

#[cfg(test)]
mod order_tests;
#[cfg(test)]
mod tests;
#[cfg(test)]
mod tests_policy;
#[cfg(test)]
mod tests_run;
#[cfg(test)]
mod tests_transfer;
#[cfg(test)]
mod transfer_tests;
#[cfg(test)]
mod withdraw_tests;
