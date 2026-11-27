//! `plugin_step` of protocol v1 (PL02, ADR 0082): the sidecar reports a step a plugin logged for its target. The core
//! believes neither of them: the run must be a plugin's run a runner of this process carries out, the step a word of
//! the `steps` of the version that run is pinned to (not of a newer one), the target its own and in flight; then the
//! step is a line of the run log.

use serde::Deserialize;
use serde_json::Value;

use super::PluginPins;
use crate::db::Database;
use crate::runs::{RunBook, RunError, StepResult, Word};
use crate::sidecar::Handler;
use crate::sidecar::rpc::{ErrorCode, RpcError};

pub const STEP_METHOD: &str = "plugin_step";

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct StepRequest {
    run_id: String,
    item_id: String,
    step: String,
    result: String,
}

/// Writes the reported step, or refuses it.
pub fn plugin_step_with(
    (book, pins): (&RunBook, &PluginPins),
    database: &Database,
    params: Value,
    now_ms: u64,
) -> Result<(), RunError> {
    let request: StepRequest = serde_json::from_value(params).map_err(|_| RunError::Malformed)?;
    let result = StepResult::parse(&request.result).ok_or(RunError::Malformed)?;
    let steps = pins.steps(&request.run_id).ok_or(RunError::UnknownRun)?;
    if !steps.contains(&request.step) {
        return Err(RunError::Malformed);
    }
    let step = Word::parse(&request.step).ok_or(RunError::Malformed)?;
    book.plugin_step(
        database,
        (&request.run_id, &request.item_id),
        (&step, result),
        now_ms,
    )
}

type StepFn = dyn Fn(Value) -> Result<(), RunError> + Send + Sync;

pub struct PluginStepHandler(Box<StepFn>);

impl PluginStepHandler {
    pub fn new(step: impl Fn(Value) -> Result<(), RunError> + Send + Sync + 'static) -> Self {
        Self(Box::new(step))
    }
}

fn code(error: RunError) -> ErrorCode {
    match error {
        RunError::Paused => ErrorCode::RunPaused,
        RunError::Finished | RunError::Stopped(_) => ErrorCode::RunStopped,
        RunError::Locked => ErrorCode::Locked,
        _ => ErrorCode::InvalidParams,
    }
}

impl Handler for PluginStepHandler {
    fn handle(&self, method: &str, params: Value) -> Result<Value, RpcError> {
        if method != STEP_METHOD {
            return Err(RpcError::new(ErrorCode::MethodNotFound));
        }
        (self.0)(params).map_err(|error| RpcError::new(code(error)))?;
        Ok(Value::Null)
    }
}
