//! The requests the sidecar sends to the core: exchange signing (T00f), transaction signing in a run (RN01a), the
//! steps of plugins (PL02), the calls of plugins the core serves (PL07) and the estimates of a trial (RN03b).

use serde_json::Value;

use crate::commands::plugins::ctx::{METHODS as CALL_METHODS, PluginCallHandler};
use crate::commands::plugins::{PluginStepHandler, STEP_METHOD};
use crate::runs::{
    ESTIMATE_REQUEST_METHOD, RunSigningHandler, SIGN_REQUEST_METHOD, TrialEstimateHandler,
};
use crate::sidecar::Handler;
use crate::sidecar::rpc::{ErrorCode, RpcError};
use crate::signer::exchange::{SIGN_METHOD, SigningHandler};

pub struct CoreRequests {
    exchange: SigningHandler,
    runs: RunSigningHandler,
    plugins: PluginStepHandler,
    calls: PluginCallHandler,
    trials: TrialEstimateHandler,
}

impl CoreRequests {
    pub fn new(
        exchange: SigningHandler,
        runs: RunSigningHandler,
        plugins: PluginStepHandler,
        calls: PluginCallHandler,
        trials: TrialEstimateHandler,
    ) -> Self {
        Self {
            exchange,
            runs,
            plugins,
            calls,
            trials,
        }
    }
}

impl Handler for CoreRequests {
    fn handle(&self, method: &str, params: Value) -> Result<Value, RpcError> {
        match method {
            SIGN_METHOD => self.exchange.handle(method, params),
            SIGN_REQUEST_METHOD => self.runs.handle(method, params),
            ESTIMATE_REQUEST_METHOD => self.trials.handle(method, params),
            STEP_METHOD => self.plugins.handle(method, params),
            _ if CALL_METHODS.contains(&method) => self.calls.handle(method, params),
            _ => Err(RpcError::new(ErrorCode::MethodNotFound)),
        }
    }
}
