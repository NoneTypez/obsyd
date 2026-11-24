//! Runs (RN01a, ADR 0006, 0051): a permit with mandatory limits, the exact tally of each run, a stop at any limit
//! with its reason, and `sign_request` — the one way a transaction gets signed. Items, retries and the events of
//! every action come with RN01b.

mod book;
mod finish;
mod handler;
mod orders;
mod sign;
mod top_ups;
mod transfers;
mod withdrawals;

use serde::Deserialize;

pub use book::RunBook;
pub use finish::RunOutcome;
pub use handler::{METHOD as SIGN_REQUEST_METHOD, RunSigningHandler};
pub use orders::{BookGate, OrderEnd, PermittedOrder};
pub use transfers::{PermittedTransfer, TransferAsset};
pub use withdrawals::{Payout, PermittedWithdrawal, WithdrawEnd};

use crate::db::{Allowed, DbError};
use crate::limits::{LimitError, LimitHit, LimitInput, Usd};
use crate::signer::evm::tx::WireTx;
use crate::vault::VaultError;

/// What a person allows when a run starts: the limits, the wallets that may sign and the addresses they may send
/// to (recipients) or call (contracts), per network (`evm:<chain id>`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Permit {
    /// The project that started the run; none for a single transfer from the wallets screen (W07, Q65 A).
    pub project_id: Option<String>,
    pub limits: LimitInput,
    pub wallet_ids: Vec<String>,
    pub allow: Vec<Allowed>,
}

/// The USD price of one whole native coin of a network, or none (an own network, no fresh price).
pub trait Pricing: Send + Sync {
    fn native_usd(&self, network: &str) -> Option<Usd>;
}

/// The simple transfers whose data the core reads itself ([[04-Архитектура]], the signing flow, step 4).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TxKind {
    Native,
    Token,
    Approve,
}

/// What the sidecar says the transaction does. The asset is the contract of a token, or the native coin when
/// there is none; `recipient` is the spender of an approve. Amounts are integer base units as decimal text.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Claim {
    pub recipient: String,
    pub amount: String,
    #[serde(default)]
    pub contract: Option<String>,
}

/// `sign_request` of protocol v1.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SignRequest {
    pub run_id: String,
    pub wallet_id: String,
    pub network: String,
    pub kind: TxKind,
    pub tx: WireTx,
    pub claim: Claim,
}

/// The signed transaction (`0x02…`) and its hash, as the sidecar sends them on.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub struct SignedTx {
    pub raw: String,
    pub hash: String,
}

/// Why a permit or a signature was refused. No variant carries an address, an amount or a key.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RunError {
    Limit(LimitError),
    Locked,
    NoWallets,
    /// A permit of exchange orders without an order (E07).
    NoOrders,
    UnknownWallet,
    /// A wallet of a network the core cannot sign for yet.
    UnsupportedWallet,
    BadAddress,
    UnknownRun,
    /// The run has stopped at this limit (or stopped before this request).
    Stopped(LimitHit),
    /// The run has ended (its one action is done or it failed, W07).
    Finished,
    WalletNotInRun,
    WrongNetwork,
    Malformed,
    ClaimMismatch,
    NotAllowlisted,
    NoPrice,
    Storage,
    SigningFailed,
}

impl From<LimitError> for RunError {
    fn from(error: LimitError) -> Self {
        Self::Limit(error)
    }
}

impl From<VaultError> for RunError {
    fn from(error: VaultError) -> Self {
        match error {
            VaultError::Locked => Self::Locked,
            VaultError::UnknownSecret | VaultError::WrongSecretKind => Self::UnknownWallet,
            _ => Self::SigningFailed,
        }
    }
}

impl From<DbError> for RunError {
    fn from(error: DbError) -> Self {
        match error {
            DbError::Closed => Self::Locked,
            DbError::NotFound => Self::UnknownWallet,
            _ => Self::Storage,
        }
    }
}

#[cfg(test)]
mod testing;
#[cfg(test)]
mod tests_finish;
#[cfg(test)]
mod tests_handler;
#[cfg(test)]
mod tests_limits;
#[cfg(test)]
mod tests_lock;
#[cfg(test)]
mod tests_orders;
#[cfg(test)]
mod tests_permit;
#[cfg(test)]
mod tests_sign;
#[cfg(test)]
mod tests_top_ups;
#[cfg(test)]
mod tests_transfers;
#[cfg(test)]
mod tests_withdrawal_costs;
#[cfg(test)]
mod tests_withdrawals;
