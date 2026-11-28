//! `sign_request` of protocol v1 (RN01a, ADR 0051): the sidecar's request reaches the runs here. The handler
//! reads the parameters and turns refusals into protocol codes; the signing is a function given by whoever owns
//! the runs (the application: its book, database and prices; tests: a bench).

use serde_json::Value;

use super::{RunError, SignRequest, SignedTx};
use crate::limits::Usd;
use crate::sidecar::Handler;
use crate::sidecar::rpc::{ErrorCode, RpcError};

pub const METHOD: &str = "sign_request";
/// The trial's request (RN03b): the same fields, an estimate instead of a signature.
pub const ESTIMATE_METHOD: &str = "estimate_request";

type SignFn = dyn Fn(SignRequest) -> Result<SignedTx, RunError> + Send + Sync;

pub struct RunSigningHandler(Box<SignFn>);

impl RunSigningHandler {
    pub fn new(
        sign: impl Fn(SignRequest) -> Result<SignedTx, RunError> + Send + Sync + 'static,
    ) -> Self {
        Self(Box::new(sign))
    }
}

/// The protocol code of a refusal. Its text is fixed: it never names the run, the wallet or an address.
pub fn code(error: RunError) -> ErrorCode {
    match error {
        RunError::Locked => ErrorCode::Locked,
        RunError::UnknownRun | RunError::WalletNotInRun => ErrorCode::RunNotAllowed,
        // A run that stopped at a limit says so: a plugin tells `limit` from `stopped` (PL02).
        RunError::Stopped(_) => ErrorCode::RunLimit,
        RunError::Finished => ErrorCode::RunStopped,
        RunError::WrongNetwork | RunError::Malformed | RunError::ClaimMismatch => {
            ErrorCode::ClaimMismatch
        }
        RunError::NotAllowlisted => ErrorCode::NotAllowlisted,
        RunError::NoPrice => ErrorCode::NoPrice,
        RunError::SigningFailed | RunError::Storage => ErrorCode::SigningFailed,
        RunError::Paused => ErrorCode::RunPaused,
        RunError::Limit(_)
        | RunError::NoWallets
        | RunError::NoOrders
        | RunError::UnknownWallet
        | RunError::UnsupportedWallet
        | RunError::BadAddress
        | RunError::UnknownItem
        | RunError::ItemState
        | RunError::StillGoing
        | RunError::NoFollowUp => ErrorCode::Internal,
    }
}

impl Handler for RunSigningHandler {
    fn handle(&self, method: &str, params: Value) -> Result<Value, RpcError> {
        if method != METHOD {
            return Err(RpcError::new(ErrorCode::MethodNotFound));
        }
        let request: SignRequest =
            serde_json::from_value(params).map_err(|_| RpcError::new(ErrorCode::InvalidParams))?;
        let signed = (self.0)(request).map_err(|error| RpcError::new(code(error)))?;
        serde_json::to_value(signed).map_err(|_| RpcError::new(ErrorCode::Internal))
    }
}

type EstimateFn = dyn Fn(SignRequest) -> Result<Usd, RunError> + Send + Sync;

/// `estimate_request` of a trial (RN03b, ADR 0088): judged as a signature is, answered with nothing to send.
pub struct TrialEstimateHandler(Box<EstimateFn>);

impl TrialEstimateHandler {
    pub fn new(
        estimate: impl Fn(SignRequest) -> Result<Usd, RunError> + Send + Sync + 'static,
    ) -> Self {
        Self(Box::new(estimate))
    }
}

impl Handler for TrialEstimateHandler {
    fn handle(&self, method: &str, params: Value) -> Result<Value, RpcError> {
        if method != ESTIMATE_METHOD {
            return Err(RpcError::new(ErrorCode::MethodNotFound));
        }
        let request: SignRequest =
            serde_json::from_value(params).map_err(|_| RpcError::new(ErrorCode::InvalidParams))?;
        (self.0)(request).map_err(|error| RpcError::new(code(error)))?;
        Ok(Value::Null)
    }
}
