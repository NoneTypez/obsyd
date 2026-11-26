//! The batch (WL-10, R2; B01, ADR 0067): the transfers of the transfer dialog as one permitted run of exact operations
//! — a preview (operations, totals, recipients, fees, the wallets left out and why), a dry run that signs and sends
//! nothing, then a queue with the status of every operation, a cancel that ends the run and a resume that permits
//! what is left. A deposit goes only to the wallet's own deposit address (never a shared one); a withdrawal only to a
//! wallet of the database. The window names wallets by id and never an address; the addresses it shows come back
//! from the core.

mod commands;
mod confirm;
mod node;
mod prepare;
mod queue;
mod send;
mod targets;
mod top_up;
mod view;

pub use commands::{
    BatchProgress, batch_state, cancel_batch, dry_run_batch, preview_batch, resume_batch,
    start_batch,
};
pub use node::{BatchNode, Checked, Lookup, Outcome, SidecarBatch, Terms, timeout_of};
pub use queue::{
    BatchBook, Runner, cancel_with, dry_run_with, preview_with, resume_with, start_with,
};

use serde::{Deserialize, Serialize};
use specta::Type;

use super::TransferDirection;
use crate::commands::wallets::{TokenAmount, UsdAmount};

/// The limits of a batch: the most it may send in USD (amounts and fees) and the most operations.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BatchLimits {
    pub max_usd: String,
    pub max_operations: u32,
}

/// A batch as the transfer dialog describes it: the exchange, the direction, the chosen wallets (`null`: every wallet
/// with its own deposit address there), the paying account of a withdrawal, the token, the amount as typed and the
/// roll of its random amounts; and the limits.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BatchRequest {
    pub direction: TransferDirection,
    pub exchange: String,
    pub wallet_ids: Option<Vec<String>>,
    pub account_id: Option<String>,
    pub token: String,
    pub amount: String,
    pub roll: u32,
    pub limits: BatchLimits,
}

/// Why a wallet is left out of a batch.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum BatchSkipReason {
    /// No deposit address of its own on the exchange in the token's network (a deposit).
    NoAddress,
    /// It does not hold the amount.
    LowBalance,
    /// It cannot pay the gas of the transfer.
    LowGas,
    /// It lives in another network than the token's (a withdrawal).
    OtherNetwork,
    /// Its amount is below the exchange's minimum (a withdrawal).
    BelowMinimum,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BatchSkip {
    pub label: String,
    pub reason: BatchSkipReason,
}

/// One operation: from a wallet (a deposit) or an account (a withdrawal) to the address it pays, the amount, its value
/// and the fee in USD.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BatchOp {
    pub wallet_id: String,
    pub from: String,
    pub to: String,
    pub amount: TokenAmount,
    pub usd: UsdAmount,
    pub fee_usd: UsdAmount,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BatchPreview {
    pub direction: TransferDirection,
    pub exchange: String,
    pub asset: String,
    pub ops: Vec<BatchOp>,
    pub skipped: Vec<BatchSkip>,
    pub total_usd: UsdAmount,
    pub fees_usd: UsdAmount,
    pub recipients: u32,
}

/// Why an operation would fail (a dry run) or failed (the queue).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum BatchOpError {
    LowGas,
    LowBalance,
    /// The node refuses the transfer.
    Reverted,
    /// The exchange does not pay out in this network now.
    Disabled,
    /// The exchange refused the request.
    Rejected,
    /// No answer: the network, the exchange or the sidecar.
    Unreachable,
    /// The core refused to sign.
    Refused,
    /// The vault was locked: the exchange cannot be signed for.
    Locked,
    /// A limit of the batch stopped it.
    Limit,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DryRunRow {
    pub wallet_id: String,
    pub error: Option<BatchOpError>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BatchDryRun {
    pub preview: BatchPreview,
    pub rows: Vec<DryRunRow>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum BatchOpStatus {
    Queued,
    Signing,
    Sent,
    Confirmed,
    Failed,
    Cancelled,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BatchOpState {
    pub wallet_id: String,
    pub status: BatchOpStatus,
    pub error: Option<BatchOpError>,
}

/// Where the queue is: running; ended with every operation sent; ended with failures; cancelled; stopped at a limit.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum BatchPhase {
    Running,
    Done,
    Partial,
    Cancelled,
    Stopped,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BatchState {
    pub preview: BatchPreview,
    pub ops: Vec<BatchOpState>,
    pub phase: BatchPhase,
    /// What the queue has spent (amounts and fees in USD) and its limit.
    pub spent_usd: UsdAmount,
    pub limit_usd: UsdAmount,
}

#[cfg(test)]
mod testing;
#[cfg(test)]
mod tests_deposit;
#[cfg(test)]
mod tests_top_up;
#[cfg(test)]
mod tests_withdraw;
