//! Runs (RN01a, ADR 0006, 0051): a permit with mandatory limits, the exact tally of each run, a stop at any limit
//! with its reason, and `sign_request` — the one way a transaction gets signed. RN01b (ADR 0078): the items of a
//! run with their statuses and attempts, a typed line in the log for every action, pause, stop by the person,
//! and the follow-up runs («Retry failed», «resume» of the rest).

mod book;
mod calls;
mod control;
pub mod events;
mod fees;
mod finish;
mod follow_up;
mod going;
mod handler;
mod items;
mod journal;
mod messages;
mod notify;
mod orders;
mod plugin_items;
mod receipts;
mod sign;
mod top_ups;
mod transfers;
mod trial;
mod withdrawals;

use serde::Deserialize;

pub use book::RunBook;
pub use events::{CATALOG_KEYS, Key, Level, Line, Var, Word};
pub use fees::GasPaid;
pub use finish::RunOutcome;
pub use going::GoingRun;
pub use handler::{
    ESTIMATE_METHOD as ESTIMATE_REQUEST_METHOD, METHOD as SIGN_REQUEST_METHOD, RunSigningHandler,
    TrialEstimateHandler,
};
pub use items::item_error;
pub use notify::RunEnd;
pub use orders::{BookGate, OrderEnd, PermittedOrder};
pub use plugin_items::StepResult;
pub use transfers::{PermittedTransfer, TransferAsset};
pub use trial::{TrialBook, TrialOutcome, TrialTarget, TrialView, TrialWallet};
pub use withdrawals::{Payout, PermittedWithdrawal, WithdrawEnd};

use crate::db::{Allowed, DbError, RunPlugin};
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
    /// The plugin a run of a project runs, pinned to its version (PL02); none for every other run.
    pub plugin: Option<RunPlugin>,
}

/// The USD price of one whole native coin of a network, or none (an own network, no fresh price).
pub trait Pricing: Send + Sync {
    fn native_usd(&self, network: &str) -> Option<Usd>;
}

/// The simple transfers whose data the core reads itself ([[04-Архитектура]], the signing flow, step 4), and the
/// contract call of a plugin (PL02), which it checks by its contract list, its value and its asset moves.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TxKind {
    Native,
    Token,
    Approve,
    Call,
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
    /// The person paused the run: it signs nothing and starts no target until it resumes (RN01b).
    Paused,
    UnknownItem,
    /// The item cannot make this move from its status.
    ItemState,
    /// The run still goes on (a follow-up needs it ended).
    StillGoing,
    /// A run with no follow-up here: a single transfer, a batch or an exchange run have their own.
    NoFollowUp,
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
pub(crate) mod testing;
#[cfg(test)]
mod tests_actions;
#[cfg(test)]
mod tests_attempts;
#[cfg(test)]
mod tests_calls;
#[cfg(test)]
mod tests_control;
#[cfg(test)]
mod tests_finish;
#[cfg(test)]
mod tests_follow_up;
#[cfg(test)]
mod tests_going;
#[cfg(test)]
mod tests_handler;
#[cfg(test)]
mod tests_items;
#[cfg(test)]
mod tests_limits;
#[cfg(test)]
mod tests_lines;
#[cfg(test)]
mod tests_lock;
#[cfg(test)]
mod tests_messages;
#[cfg(test)]
mod tests_notify;
#[cfg(test)]
mod tests_orders;
#[cfg(test)]
mod tests_permit;
#[cfg(test)]
mod tests_plugin_items;
#[cfg(test)]
mod tests_receipts;
#[cfg(test)]
mod tests_sign;
#[cfg(test)]
mod tests_top_ups;
#[cfg(test)]
mod tests_transfers;
#[cfg(test)]
mod tests_trial;
#[cfg(test)]
mod tests_withdrawal_costs;
#[cfg(test)]
mod tests_withdrawals;
