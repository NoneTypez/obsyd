//! The exchange as the withdrawal flow asks it (E06): `exchange.withdraw` of the sidecar, one withdrawal inside
//! a run, signed by the core. Only ids, the coin, the network code, the wallet's public address and decimal text
//! go out.

use std::time::Duration;

use serde_json::{Value, json};

use super::ExchangeTransferError as Error;
use crate::sidecar::SidecarError;
use crate::sidecar::rpc::ErrorCode;
use crate::signer::exchange::ExchangeId;

/// How long the core waits for the exchange to take a withdrawal.
pub const WITHDRAW_CALL_TIMEOUT: Duration = Duration::from_secs(30);

/// One withdrawal for the sidecar.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WithdrawCall {
    pub exchange: ExchangeId,
    pub account: String,
    pub run: String,
    pub coin: String,
    /// The unified network code of ccxt (`ARBONE`): the sidecar turns it into the exchange's own name.
    pub network: &'static str,
    pub address: String,
    pub amount: String,
    /// The core's id of the request; an exchange that takes none ignores it.
    pub client_id: String,
}

pub trait WithdrawNode {
    /// Asks the exchange for the withdrawal; its id of the request.
    fn withdraw(&self, call: &WithdrawCall) -> Result<String, Error>;
}

pub struct SidecarWithdraw<F> {
    ask: F,
    base_url: Option<String>,
}

impl<F: Fn(&str, Value) -> Result<Value, SidecarError>> SidecarWithdraw<F> {
    pub fn new(ask: F) -> Self {
        Self {
            ask,
            base_url: None,
        }
    }

    /// A stub exchange or a test network at `base_url`.
    pub fn at(ask: F, base_url: &str) -> Self {
        Self {
            ask,
            base_url: Some(base_url.to_owned()),
        }
    }
}

pub(super) fn from_sidecar(error: SidecarError) -> Error {
    let is = |code: ErrorCode, rpc: &crate::sidecar::rpc::RpcError| rpc.code == code.code();
    match error {
        SidecarError::Rpc(rpc) if is(ErrorCode::ExchangePermission, &rpc) => Error::NoWithdrawRight,
        SidecarError::Rpc(rpc)
            if is(ErrorCode::ExchangeRefused, &rpc) || is(ErrorCode::ExchangeAuth, &rpc) =>
        {
            Error::Rejected
        }
        SidecarError::Rpc(rpc) if is(ErrorCode::NetworkUnavailable, &rpc) => Error::Unreachable,
        SidecarError::Rpc(rpc) if is(ErrorCode::Locked, &rpc) => Error::Locked,
        SidecarError::Rpc(rpc) if is(ErrorCode::OperationNotAllowed, &rpc) => Error::Unsupported,
        SidecarError::Rpc(_) => Error::Refused,
        SidecarError::Timeout | SidecarError::BadReply => Error::Unreachable,
        _ => Error::SidecarUnavailable,
    }
}

impl<F: Fn(&str, Value) -> Result<Value, SidecarError>> WithdrawNode for SidecarWithdraw<F> {
    fn withdraw(&self, call: &WithdrawCall) -> Result<String, Error> {
        let mut params = json!({
            "exchange": call.exchange.as_str(),
            "account": call.account,
            "run": call.run,
            "withdrawal": {
                "coin": call.coin,
                "network": call.network,
                "address": call.address,
                "amount": call.amount,
                "clientId": call.client_id,
            },
        });
        if let Some(base_url) = &self.base_url {
            params["baseUrl"] = json!(base_url);
        }
        let reply = (self.ask)("exchange.withdraw", params).map_err(from_sidecar)?;
        match reply["id"].as_str() {
            Some(id) if !id.is_empty() => Ok(id.to_owned()),
            _ => Err(Error::Unreachable),
        }
    }
}
