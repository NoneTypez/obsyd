//! Transfers between wallets and exchanges (EX-08, EX-09; E06, ADR 0065): a deposit from wallets to their own
//! deposit addresses on an exchange, a withdrawal from an exchange account to wallets.
//!
//! The window gets what the transfer dialog shows: `transfer_options` (the wallets, the accounts, the tokens)
//! and `plan_transfer` (how the typed amount is understood and what it comes to). Every amount is decided here,
//! in exact decimals (`amount.rs`). The core functions behind the buttons of the batch (B01) are here too and
//! have no command yet: `deposit_with` (a transfer of W07 to the wallet's own deposit address, never a shared
//! one) and `withdraw_with` (a run of exactly one withdrawal to a wallet of the database, `runs/withdrawals.rs`).
//! `transfer_targets` (W09) tells a row menu which exchanges the chosen wallets can deposit to or be paid from.

pub mod amount;
pub mod batch;
mod commands;
mod deposit;
mod node;
mod options;
mod plan;
mod scope;
mod targets;
mod withdraw;

pub use commands::{plan_transfer, transfer_options, transfer_targets};
pub use deposit::{DepositRequest, deposit_with, own_deposit};
pub use node::{SidecarWithdraw, WITHDRAW_CALL_TIMEOUT, WithdrawCall, WithdrawNode};
pub use options::options_with;
pub use plan::plan_with;
pub use targets::targets_with;
pub use withdraw::{WithdrawRequest, WithdrawRequested, withdraw_with};

use serde::{Deserialize, Serialize};
use specta::Type;

use super::wallets::TokenAmount;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum TransferDirection {
    /// From wallets to their own deposit addresses on the exchange.
    Deposit,
    /// From an account of the exchange to the wallets' own addresses.
    Withdraw,
}

/// What a transfer acts on: the exchange, the chosen wallets (`null`: every wallet with its own deposit address
/// on the exchange) and, for a withdrawal, the account that pays (`null`: the main one).
#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TransferScope {
    pub direction: TransferDirection,
    pub exchange: String,
    pub wallet_ids: Option<Vec<String>>,
    pub account_id: Option<String>,
}

/// A connected exchange: its ccxt id and its name on the screen.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TransferExchange {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TransferAccount {
    pub id: String,
    pub label: String,
    pub main: bool,
}

/// A token of the dialog: an asset in one network. `key` names it in `plan_transfer`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TransferToken {
    pub key: String,
    pub asset: String,
    /// The name of the network; the screen shows it when `shows_network`.
    pub network: String,
    /// The asset is offered in several networks.
    pub shows_network: bool,
    /// The most decimals an amount of it may have.
    pub decimals: u32,
    /// What the source holds: the account (a withdrawal) or the only wallet (a deposit from one wallet).
    pub available: Option<TokenAmount>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TransferOptions {
    pub wallets: u32,
    /// The label of the only wallet.
    pub wallet_label: Option<String>,
    /// The connected exchanges a transfer of this direction can use.
    pub exchanges: Vec<TransferExchange>,
    pub accounts: Vec<TransferAccount>,
    pub account_id: Option<String>,
    /// Whether the key of the paying account may withdraw: `false` is known before anything is sent, `null`
    /// when the exchange does not say (or for a deposit).
    pub withdraw_right: Option<bool>,
    /// `false`: the core has no withdrawals on this exchange (HTX).
    pub supported: bool,
    pub tokens: Vec<TransferToken>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TransferPlanRequest {
    pub direction: TransferDirection,
    pub exchange: String,
    pub wallet_ids: Option<Vec<String>>,
    pub account_id: Option<String>,
    /// The `key` of a token of `transfer_options`.
    pub token: String,
    /// The amount as typed (`0.5`, `25%`, `0.002 - 0.15`, `all`).
    pub amount: String,
    /// Which roll of the random amounts this is: the same number gives the same amounts, another one others.
    pub roll: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum AmountKind {
    Exact,
    Percent,
    Range,
    RangePercent,
    All,
}

/// How the amount is understood and what it comes to. `from` and `to` are amounts of the token, or percents.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TransferPlan {
    pub kind: AmountKind,
    pub from: Option<TokenAmount>,
    pub to: Option<TokenAmount>,
    /// What every wallet keeps of a native coin when its whole balance goes.
    pub reserve: Option<TokenAmount>,
    /// The sum over the wallets that take part.
    pub total: TokenAmount,
    /// Wallets that take part.
    pub ready: u32,
    /// Wallets that do not hold the amount (a deposit).
    pub short: u32,
    /// Wallets without their own deposit address on the exchange (a deposit).
    pub no_address: u32,
    /// Wallets of another network than the token's (a withdrawal).
    pub other_network: u32,
    /// The total is more than the account has (a withdrawal).
    pub over: bool,
    pub available: Option<TokenAmount>,
    pub valid: bool,
}

/// Whether an exchange can take part in a transfer of the chosen wallets, and why not.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum TargetState {
    Ok,
    /// No account of the exchange is connected.
    NotConnected,
    /// The last read of the exchange failed: it cannot pay out now (a deposit needs no answer from it).
    NotResponding,
    /// None of the chosen wallets has a deposit address of its own there (a deposit).
    NoAddress,
    /// The core has no withdrawals on this exchange (HTX).
    Unsupported,
}

/// A row of an exchange submenu. It names the exchange and counts wallets; it never carries an address.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TransferTarget {
    pub id: String,
    pub name: String,
    pub state: TargetState,
    /// Chosen wallets without a deposit address of their own on the exchange (a deposit leaves them out).
    pub missing: u32,
}

/// The eight exchanges for each direction, in the order of the core.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TransferTargets {
    pub deposit: Vec<TransferTarget>,
    pub withdraw: Vec<TransferTarget>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum ExchangeTransferError {
    Locked,
    UnknownExchange,
    UnknownAccount,
    UnknownWallet,
    UnknownToken,
    /// No withdrawals on this exchange, or a wallet, network or asset the core cannot send yet.
    Unsupported,
    /// The key of the account has no withdrawal right: known from the stored rights before anything is sent,
    /// or said by the exchange.
    NoWithdrawRight,
    /// The wallet has no deposit address of its own on the exchange in this network.
    NoAddress,
    NotEnough,
    BadAmount,
    AmountEmpty,
    AmountSyntax,
    AmountMixed,
    AmountOrder,
    AmountPercent,
    AmountZero,
    AmountDecimals,
    /// The fee of a deposit has no fresh USD price.
    NoPrice,
    /// The exchange refused the request.
    Rejected,
    /// The core refused to sign.
    Refused,
    /// Another batch is running (B01).
    Busy,
    /// No batch to cancel, resume or show (B01).
    NoBatch,
    /// The typed number is not the number of operations (B01).
    TypedMismatch,
    /// No operation to send (B01).
    NothingToSend,
    /// The limits of a batch are missing, zero or above the ceiling (B01).
    BadLimits,
    Unreachable,
    SidecarUnavailable,
    Storage,
}

impl ExchangeTransferError {
    fn word(self) -> &'static str {
        match self {
            Self::Locked => "locked",
            Self::NoWithdrawRight => "no_permission",
            Self::Rejected => "rejected",
            Self::Refused => "refused",
            Self::Unreachable => "unreachable",
            Self::SidecarUnavailable => "no_sidecar",
            _ => "invalid",
        }
    }
}

#[cfg(test)]
mod amount_tests;
#[cfg(test)]
mod testing;
#[cfg(test)]
mod tests_deposit;
#[cfg(test)]
mod tests_options;
#[cfg(test)]
mod tests_plan;
#[cfg(test)]
mod tests_targets;
#[cfg(test)]
mod tests_withdraw;
