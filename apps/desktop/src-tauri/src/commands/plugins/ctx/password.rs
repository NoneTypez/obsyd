//! `account_password` (PL03): the password of the target profile's account, for the sidecar to type into one page of
//! the browser (a class 2 secret, ADR 0011); the plugin never sees it. The page's host is judged first against the
//! core's table: a host outside it reads neither the target nor the vault. Only the target in flight of a run is
//! served — a trial (RN03b) types nothing, so it gets no password.

use serde::Deserialize;
use serde_json::{Value, json};

use super::services::password_host;
use super::token::{from_vault, secret_of};
use super::{CallError, CallScope, parse};
use crate::db::RunItem;
use crate::runs::RunError;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct PasswordRequest {
    run_id: String,
    item_id: String,
    service: String,
    login: Option<String>,
    host: String,
}

pub(super) fn account_password(scope: &CallScope<'_>, params: Value) -> Result<Value, CallError> {
    let request: PasswordRequest = parse(params)?;
    if !password_host(&request.service, &request.host) {
        return Err(CallError::HostNotAllowed);
    }
    let item = run_target(scope, &request.run_id, &request.item_id)?;
    let (password, _) = scope.vault.call(|vault| {
        Ok(
            secret_of(vault, &item, &request.service, request.login.as_deref())
                .and_then(|secret| vault.account_password(secret).map_err(from_vault)),
        )
    });
    let password = password.map_err(|_| CallError::Locked)??;
    Ok(json!({ "password": password.as_str() }))
}

/// The target in flight of a run a runner of this process carries out; a trial's is not one.
fn run_target(scope: &CallScope<'_>, run: &str, item: &str) -> Result<RunItem, CallError> {
    if scope.pins.steps(run).is_none() {
        return Err(CallError::Run(RunError::UnknownRun));
    }
    scope.book.item_in_flight(run, item).map_err(CallError::Run)
}
