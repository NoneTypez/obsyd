//! The core side of a plugin's `ctx` calls the sidecar cannot serve alone (PL07): an EIP-191 message signature, the
//! token of an account for one request to its service, the main account of an exchange for a balance read and the
//! target wallet's own deposit address; PL03 adds the password of an account for one page of the browser. The sidecar names only the run and the target (`runId`, `itemId`); the core
//! serves the target in flight of a run its runner carries out, and takes the wallet, the profile and the account from
//! that target — never from the call.

mod exchange;
mod password;
mod services;
mod token;

use serde::Deserialize;
use serde::de::DeserializeOwned;
use serde_json::{Value, json};

use super::PluginPins;
use crate::commands::VaultHandle;
use crate::db::{Database, DbError, RunItem};
use crate::runs::{RunBook, RunError, TrialBook};
use crate::sidecar::rpc::ErrorCode;
use crate::signer::evm::message::Message;

pub const SIGN_MESSAGE_METHOD: &str = "sign_message";
pub const ACCOUNT_TOKEN_METHOD: &str = "account_token";
pub const ACCOUNT_PASSWORD_METHOD: &str = "account_password";
pub const EXCHANGE_ACCOUNT_METHOD: &str = "plugin_exchange_account";
pub const DEPOSIT_ADDRESS_METHOD: &str = "plugin_deposit_address";

/// The methods this module serves.
pub const METHODS: [&str; 5] = [
    SIGN_MESSAGE_METHOD,
    ACCOUNT_TOKEN_METHOD,
    ACCOUNT_PASSWORD_METHOD,
    EXCHANGE_ACCOUNT_METHOD,
    DEPOSIT_ADDRESS_METHOD,
];

/// Why a call is refused. Never carries a value of the call.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CallError {
    Run(RunError),
    /// The host is not one of the service's own (or the service keeps no token, or no password host: PL03).
    HostNotAllowed,
    /// Nothing of the kind is stored for the target.
    NotFound,
    Invalid,
    Unknown,
    Locked,
    Storage,
}

/// What a call reaches in the core.
pub struct CallScope<'a> {
    pub vault: &'a VaultHandle,
    pub book: &'a RunBook,
    /// The trial of this process (RN03b): its target in flight is served too.
    pub trials: &'a TrialBook,
    pub pins: &'a PluginPins,
    pub now_ms: u64,
    /// Tests: the origin of a stub exchange the balance read goes to; the application names none.
    pub exchange_url: Option<&'a str>,
}

pub fn plugin_call_with(
    scope: &CallScope<'_>,
    method: &str,
    params: Value,
) -> Result<Value, CallError> {
    match method {
        SIGN_MESSAGE_METHOD => sign_message(scope, params),
        ACCOUNT_TOKEN_METHOD => token::account_token(scope, params),
        ACCOUNT_PASSWORD_METHOD => password::account_password(scope, params),
        EXCHANGE_ACCOUNT_METHOD => exchange::exchange_account(scope, params),
        DEPOSIT_ADDRESS_METHOD => exchange::deposit_address(scope, params),
        _ => Err(CallError::Unknown),
    }
}

/// The protocol code of a refusal.
pub fn code(error: CallError) -> ErrorCode {
    match error {
        CallError::Run(RunError::Paused) => ErrorCode::RunPaused,
        CallError::Run(RunError::Finished) => ErrorCode::RunStopped,
        CallError::Run(RunError::Stopped(_)) => ErrorCode::RunLimit,
        CallError::Run(RunError::Locked) | CallError::Locked => ErrorCode::Locked,
        CallError::Run(
            RunError::UnknownRun
            | RunError::UnknownItem
            | RunError::ItemState
            | RunError::WalletNotInRun,
        ) => ErrorCode::RunNotAllowed,
        CallError::Run(_) => ErrorCode::SigningFailed,
        CallError::HostNotAllowed => ErrorCode::NotAllowlisted,
        CallError::NotFound => ErrorCode::NotFound,
        CallError::Invalid => ErrorCode::InvalidParams,
        CallError::Unknown => ErrorCode::MethodNotFound,
        CallError::Storage => ErrorCode::Internal,
    }
}

fn parse<T: DeserializeOwned>(params: Value) -> Result<T, CallError> {
    serde_json::from_value(params).map_err(|_| CallError::Invalid)
}

fn from_db(_: DbError) -> CallError {
    CallError::Storage
}

fn database(scope: &CallScope<'_>) -> Result<Database, CallError> {
    let (database, _) = scope.vault.call(|vault| Ok(vault.store_mut().database()));
    database.map_err(|_| CallError::Locked)
}

/// The target in flight of a run — or of the trial (RN03b) — a runner of this process carries out.
fn target(scope: &CallScope<'_>, run: &str, item: &str) -> Result<RunItem, CallError> {
    if scope.pins.steps(run).is_none() {
        return Err(CallError::Run(RunError::UnknownRun));
    }
    match scope.book.item_in_flight(run, item) {
        Err(RunError::UnknownRun) => scope.trials.item_in_flight(run, item),
        found => found,
    }
    .map_err(CallError::Run)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct MessageRequest {
    run_id: String,
    item_id: String,
    text: String,
}

/// `sign_message`: an EIP-191 text signed with the key of the target in flight (one action of the run).
fn sign_message(scope: &CallScope<'_>, params: Value) -> Result<Value, CallError> {
    let request: MessageRequest = parse(params)?;
    let message = Message::parse(&request.text).map_err(|_| CallError::Invalid)?;
    if scope.pins.steps(&request.run_id).is_none() {
        return Err(CallError::Run(RunError::UnknownRun));
    }
    let database = database(scope)?;
    let at = (request.run_id.as_str(), request.item_id.as_str());
    let signature = scope
        .book
        .sign_message(&database, at, &message, scope.now_ms)
        .map_err(CallError::Run)?;
    Ok(json!({ "signature": signature }))
}

#[cfg(test)]
mod stand;
#[cfg(test)]
mod tests;
#[cfg(test)]
mod tests_browser;
#[cfg(test)]
mod tests_exchange;
#[cfg(test)]
mod tests_password;
#[cfg(test)]
mod tests_trial;

type CallFn = dyn Fn(&str, Value) -> Result<Value, CallError> + Send + Sync;

/// The handler of `METHODS` in the core's answer to the sidecar.
pub struct PluginCallHandler(Box<CallFn>);

impl PluginCallHandler {
    pub fn new(
        call: impl Fn(&str, Value) -> Result<Value, CallError> + Send + Sync + 'static,
    ) -> Self {
        Self(Box::new(call))
    }
}

impl crate::sidecar::Handler for PluginCallHandler {
    fn handle(&self, method: &str, params: Value) -> Result<Value, crate::sidecar::rpc::RpcError> {
        use crate::sidecar::rpc::RpcError;
        if !METHODS.contains(&method) {
            return Err(RpcError::new(ErrorCode::MethodNotFound));
        }
        (self.0)(method, params).map_err(|error| RpcError::new(code(error)))
    }
}
