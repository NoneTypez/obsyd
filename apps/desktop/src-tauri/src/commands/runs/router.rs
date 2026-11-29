//! The requests the sidecar sends to the core: exchange signing (T00f), transaction signing in a run (RN01a), the
//! steps of plugins (PL02), the calls of plugins the core serves (PL07), the estimates of a trial (RN03b) and the
//! reads of own exchange adapters (E09).

use serde_json::Value;

use crate::commands::exchanges::{ADAPTER_SIGN_METHOD, AdapterSignHandler};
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
    adapters: Option<AdapterSignHandler>,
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
            adapters: None,
        }
    }

    /// Serves the reads of own exchange adapters too (E09).
    #[must_use]
    pub fn with_adapters(mut self, adapters: AdapterSignHandler) -> Self {
        self.adapters = Some(adapters);
        self
    }
}

impl Handler for CoreRequests {
    fn handle(&self, method: &str, params: Value) -> Result<Value, RpcError> {
        match method {
            SIGN_METHOD => self.exchange.handle(method, params),
            SIGN_REQUEST_METHOD => self.runs.handle(method, params),
            ESTIMATE_REQUEST_METHOD => self.trials.handle(method, params),
            STEP_METHOD => self.plugins.handle(method, params),
            ADAPTER_SIGN_METHOD => match &self.adapters {
                Some(adapters) => adapters.handle(method, params),
                None => Err(RpcError::new(ErrorCode::MethodNotFound)),
            },
            _ if CALL_METHODS.contains(&method) => self.calls.handle(method, params),
            _ => Err(RpcError::new(ErrorCode::MethodNotFound)),
        }
    }
}
