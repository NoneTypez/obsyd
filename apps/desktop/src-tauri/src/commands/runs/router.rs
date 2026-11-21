//! The requests the sidecar sends to the core: exchange signing (T00f) and transaction signing in a run (RN01a).

use serde_json::Value;

use crate::runs::{RunSigningHandler, SIGN_REQUEST_METHOD};
use crate::sidecar::Handler;
use crate::sidecar::rpc::{ErrorCode, RpcError};
use crate::signer::exchange::{SIGN_METHOD, SigningHandler};

pub struct CoreRequests {
    exchange: SigningHandler,
    runs: RunSigningHandler,
}

impl CoreRequests {
    pub fn new(exchange: SigningHandler, runs: RunSigningHandler) -> Self {
        Self { exchange, runs }
    }
}

impl Handler for CoreRequests {
    fn handle(&self, method: &str, params: Value) -> Result<Value, RpcError> {
        match method {
            SIGN_METHOD => self.exchange.handle(method, params),
            SIGN_REQUEST_METHOD => self.runs.handle(method, params),
            _ => Err(RpcError::new(ErrorCode::MethodNotFound)),
        }
    }
}
