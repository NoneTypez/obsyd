//! The requests the sidecar sends to the core: exchange signing (T00f), transaction signing in a run (RN01a), the
//! steps of plugins (PL02) and the calls of plugins the core serves (PL07).

use serde_json::Value;

use crate::commands::plugins::ctx::{METHODS as CALL_METHODS, PluginCallHandler};
use crate::commands::plugins::{PluginStepHandler, STEP_METHOD};
use crate::runs::{RunSigningHandler, SIGN_REQUEST_METHOD};
use crate::sidecar::Handler;
use crate::sidecar::rpc::{ErrorCode, RpcError};
use crate::signer::exchange::{SIGN_METHOD, SigningHandler};

pub struct CoreRequests {
    exchange: SigningHandler,
    runs: RunSigningHandler,
    plugins: PluginStepHandler,
    calls: PluginCallHandler,
}

impl CoreRequests {
    pub fn new(
        exchange: SigningHandler,
        runs: RunSigningHandler,
        plugins: PluginStepHandler,
        calls: PluginCallHandler,
    ) -> Self {
        Self {
            exchange,
            runs,
            plugins,
            calls,
        }
    }
}

impl Handler for CoreRequests {
    fn handle(&self, method: &str, params: Value) -> Result<Value, RpcError> {
        match method {
            SIGN_METHOD => self.exchange.handle(method, params),
            SIGN_REQUEST_METHOD => self.runs.handle(method, params),
            STEP_METHOD => self.plugins.handle(method, params),
            _ if CALL_METHODS.contains(&method) => self.calls.handle(method, params),
            _ => Err(RpcError::new(ErrorCode::MethodNotFound)),
        }
    }
}
