//! The transfer as the core asks the sidecar (W07, ADR 0052): `evm.quote` for the gas and the fees, `evm.send` to
//! build, have the core sign (`sign_request`) and send. Only public data crosses: addresses, amounts, the run id.
//! Every answer is checked here; a refusal of the run comes back as the protocol code the core gave.

use std::time::Duration;

use serde_json::{Value, json};

use super::receipt::{Receipt, read_receipt, receipt_params};
use crate::commands::SidecarNode;
use crate::sidecar::SidecarError;
use crate::sidecar::rpc::ErrorCode;

/// How long the core waits for `evm.send`: the node calls of the build, the signature and the sending.
pub const SEND_CALL_TIMEOUT: Duration = Duration::from_secs(90);

/// What to transfer: the native coin (no contract) or a token; addresses in EIP-55, the amount in base units.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TransferCall {
    pub rpc_url: String,
    pub from: String,
    pub recipient: String,
    pub amount: String,
    pub contract: Option<String>,
}

/// The run that allows the transfer.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RunRef {
    pub run_id: String,
    pub wallet_id: String,
    pub network: String,
}

/// The node's estimate: gas units and the highest fee per gas, as digits.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FeeEstimate {
    pub gas: String,
    pub max_fee_per_gas: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SendError {
    /// The node did not answer, refused or answered something malformed.
    Network,
    NoSidecar,
    /// The core refused to sign (the claim, the allow list, the run).
    Refused,
    NoPrice,
    Locked,
}

pub trait TransferNode {
    fn quote(&self, call: &TransferCall) -> Result<FeeEstimate, SendError>;
    /// Returns the hash of the transaction the network took.
    fn send(&self, call: &TransferCall, run: &RunRef) -> Result<String, SendError>;
    /// What became of the transaction `hash` of the sender `from` (W07b); a node that cannot tell is silent.
    fn receipt(&self, _rpc_url: &str, _hash: &str, _from: &str) -> Result<Receipt, SendError> {
        Err(SendError::Network)
    }
}

fn from_sidecar(error: SidecarError) -> SendError {
    let code = |known: ErrorCode, rpc: &crate::sidecar::rpc::RpcError| rpc.code == known.code();
    match error {
        SidecarError::Rpc(rpc) if code(ErrorCode::NoPrice, &rpc) => SendError::NoPrice,
        SidecarError::Rpc(rpc) if code(ErrorCode::Locked, &rpc) => SendError::Locked,
        SidecarError::Rpc(rpc) if code(ErrorCode::NetworkUnavailable, &rpc) => SendError::Network,
        SidecarError::Rpc(_) => SendError::Refused,
        SidecarError::Timeout | SidecarError::BadReply => SendError::Network,
        SidecarError::Missing
        | SidecarError::Spawn
        | SidecarError::Exited
        | SidecarError::NotRunning
        | SidecarError::Protocol(_)
        | SidecarError::ProtocolMismatch => SendError::NoSidecar,
    }
}

/// The parameters of `evm.quote`, `evm.send` and `evm.check` that name the transfer.
pub(crate) fn params(call: &TransferCall) -> Value {
    let mut params = json!({
        "rpcUrl": call.rpc_url,
        "from": call.from,
        "kind": if call.contract.is_some() { "token" } else { "native" },
        "recipient": call.recipient,
        "amount": call.amount,
    });
    if let Some(contract) = &call.contract {
        params["contract"] = json!(contract);
    }
    params
}

fn digits(reply: &Value, field: &str) -> Result<String, SendError> {
    match reply.get(field).and_then(Value::as_str) {
        Some(text) if !text.is_empty() && text.bytes().all(|b| b.is_ascii_digit()) => {
            Ok(text.to_owned())
        }
        _ => Err(SendError::Network),
    }
}

fn is_hash(text: &str) -> bool {
    text.strip_prefix("0x")
        .is_some_and(|hex| hex.len() == 64 && hex.bytes().all(|b| b.is_ascii_hexdigit()))
}

impl<F: Fn(&str, Value) -> Result<Value, SidecarError>> TransferNode for SidecarNode<F> {
    fn quote(&self, call: &TransferCall) -> Result<FeeEstimate, SendError> {
        let reply = (self.0)("evm.quote", params(call)).map_err(from_sidecar)?;
        Ok(FeeEstimate {
            gas: digits(&reply, "gas")?,
            max_fee_per_gas: digits(&reply, "maxFeePerGas")?,
        })
    }

    fn send(&self, call: &TransferCall, run: &RunRef) -> Result<String, SendError> {
        let mut params = params(call);
        params["runId"] = json!(run.run_id);
        params["walletId"] = json!(run.wallet_id);
        params["network"] = json!(run.network);
        let reply = (self.0)("evm.send", params).map_err(from_sidecar)?;
        match reply.get("hash").and_then(Value::as_str) {
            Some(hash) if is_hash(hash) => Ok(hash.to_ascii_lowercase()),
            _ => Err(SendError::Network),
        }
    }

    fn receipt(&self, rpc_url: &str, hash: &str, from: &str) -> Result<Receipt, SendError> {
        let params = receipt_params(rpc_url, hash, Some(from));
        let reply = (self.0)("evm.receipt", params).map_err(from_sidecar)?;
        read_receipt(&reply).ok_or(SendError::Network)
    }
}
