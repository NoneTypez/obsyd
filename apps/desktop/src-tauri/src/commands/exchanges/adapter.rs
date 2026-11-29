//! The key check of an own exchange through its adapter (E09, ADR 0091). The core starts a call — the account,
//! the adapter's spec from its stored manifest, a minute — and asks the sidecar `adapter.call`; the adapter's
//! `ctx.exchange.request` comes back as `adapter_sign_request`, which the core signs only for that call, by that
//! spec. The vault lock is held to read the rows and to sign, never while the sidecar works.

use std::collections::HashMap;
use std::path::Path;
use std::sync::{Mutex, PoisonError};
use std::time::Duration;

use serde::Deserialize;
use serde_json::{Value, json};

use super::flow::{from_db, from_vault};
use super::node::{ExchangeNode, FoundAddress, from_sidecar};
use super::{ExchangeError, KeyPermissions, SpotBalance};
use crate::commands::VaultHandle;
use crate::db::{Exchanges, Plugins, new_id};
use crate::sidecar::rpc::{ErrorCode, RpcError};
use crate::sidecar::{Handler, SidecarError};
use crate::signer::exchange::adapter::{AdapterRead, AdapterSpec, sign_adapter};
use crate::signer::exchange::{ExchangeId, SignError};
use crate::vault::{SecretId, VaultError, VaultEvent, VaultState};

/// The method of the sidecar that asks the core to sign an adapter's read.
pub const ADAPTER_SIGN_METHOD: &str = "adapter_sign_request";
/// How long a call may sign: the sidecar's minute and a margin.
const CALL_MS: u64 = 75_000;
const CALL_TIMEOUT: Duration = Duration::from_secs(75);

type Events = Vec<VaultEvent>;
type Ask<'a> = &'a (dyn Fn(&str, Value, Duration) -> Result<Value, SidecarError> + Sync);

struct Call {
    secret: SecretId,
    spec: AdapterSpec,
    until_ms: u64,
}

/// The adapter calls this process started and has not finished (managed state).
#[derive(Default)]
pub struct AdapterCalls(Mutex<HashMap<String, Call>>);

impl AdapterCalls {
    fn put(&self, id: &str, call: Call) {
        self.0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .insert(id.to_owned(), call);
    }

    fn take(&self, id: &str) {
        self.0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .remove(id);
    }

    fn live(&self, id: &str, now_ms: u64) -> Option<(SecretId, AdapterSpec)> {
        let calls = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        let call = calls.get(id).filter(|call| now_ms <= call.until_ms)?;
        Some((call.secret, call.spec.clone()))
    }

    pub fn is_empty(&self) -> bool {
        self.0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .is_empty()
    }
}

/// What runs an adapter: the sidecar, the folder of installed plugins, the calls and the core's clock.
pub struct AdapterSide<'a> {
    pub ask: Ask<'a>,
    pub root: &'a Path,
    pub calls: &'a AdapterCalls,
    pub now_ms: &'a (dyn Fn() -> u64 + Sync),
    /// Test seam: how the sidecar reaches the adapter's host (a forwarding proxy); the application gives none.
    pub via: Option<Value>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct SignParams {
    call_id: String,
    method: String,
    path: String,
    #[serde(default)]
    query: Vec<(String, String)>,
}

fn sign_code(error: SignError) -> ErrorCode {
    match error {
        SignError::Locked => ErrorCode::Locked,
        SignError::MalformedRequest => ErrorCode::MalformedRequest,
        SignError::OperationNotAllowed => ErrorCode::OperationNotAllowed,
        _ => ErrorCode::SigningFailed,
    }
}

/// Signs the read of a call this process started; anything else is refused.
pub fn adapter_sign_with(
    vault: &VaultHandle,
    calls: &AdapterCalls,
    params: Value,
    now_ms: u64,
) -> (Result<Value, RpcError>, Events) {
    let Ok(params) = serde_json::from_value::<SignParams>(params) else {
        return (Err(RpcError::new(ErrorCode::InvalidParams)), Vec::new());
    };
    let Some((secret, spec)) = calls.live(&params.call_id, now_ms) else {
        return (
            Err(RpcError::new(ErrorCode::OperationNotAllowed)),
            Vec::new(),
        );
    };
    let read = AdapterRead {
        method: params.method,
        path: params.path,
        query: params.query,
    };
    let (signed, events) = vault.call(|v| Ok(sign_adapter(&spec, v, secret, &read, now_ms)));
    let result = match signed {
        Ok(Ok(signed)) => Ok(json!({ "url": signed.url, "headers": signed.headers })),
        Ok(Err(error)) => Err(RpcError::new(sign_code(error))),
        Err(VaultError::Locked) => Err(RpcError::new(ErrorCode::Locked)),
        Err(_) => Err(RpcError::new(ErrorCode::SigningFailed)),
    };
    (result, events)
}

/// `adapter_sign_request` for the sidecar's requests (`CoreRequests`).
pub struct AdapterSignHandler(Box<dyn Fn(Value) -> Result<Value, RpcError> + Send + Sync>);

impl AdapterSignHandler {
    pub fn new(sign: impl Fn(Value) -> Result<Value, RpcError> + Send + Sync + 'static) -> Self {
        Self(Box::new(sign))
    }
}

impl Handler for AdapterSignHandler {
    fn handle(&self, _: &str, params: Value) -> Result<Value, RpcError> {
        (self.0)(params)
    }
}

/// The installed version and spec of an enabled adapter, and the vault record of an account of its exchange.
fn lookup(
    vault: &VaultHandle,
    key: &str,
    account: &str,
) -> (
    Result<(String, AdapterSpec, SecretId), ExchangeError>,
    Events,
) {
    let (found, events) = vault.call(|v| {
        if v.status()? != VaultState::Unlocked {
            return Err(VaultError::Locked);
        }
        let database = v.store_mut().database();
        Ok((
            Plugins::new(database.clone()).by_key(key),
            Exchanges::new(database).signing_account(account),
        ))
    });
    let result = found.map_err(from_vault).and_then(|(plugin, owner)| {
        let plugin = plugin
            .map_err(from_db)?
            .filter(|p| p.enabled)
            .ok_or(ExchangeError::Refused)?;
        let manifest: Value =
            serde_json::from_str(&plugin.manifest).map_err(|_| ExchangeError::Refused)?;
        let spec = AdapterSpec::from_manifest(&manifest).map_err(|_| ExchangeError::Refused)?;
        let (exchange, secret) = owner
            .map_err(from_db)?
            .ok_or(ExchangeError::UnknownAccount)?;
        let secret = secret.filter(|_| exchange == format!("adapter:{key}"));
        Ok((
            plugin.code_hash,
            spec,
            secret.ok_or(ExchangeError::UnknownAccount)?,
        ))
    });
    (result, events)
}

fn rights_of(value: &Value) -> Result<KeyPermissions, ExchangeError> {
    let flag = |name: &str| match &value[name] {
        Value::Null => Ok(None),
        Value::Bool(flag) => Ok(Some(*flag)),
        _ => Err(ExchangeError::Refused),
    };
    let read = value["read"].as_bool().ok_or(ExchangeError::Refused)?;
    let rights = KeyPermissions {
        read,
        spot: flag("spot")?,
        withdraw: flag("withdraw")?,
    };
    if read {
        Ok(rights)
    } else {
        Err(ExchangeError::NoPermission)
    }
}

/// Runs one operation of the adapter installed under `key` for an account of its exchange: the core starts the
/// call (the account's record and the adapter's spec), the sidecar runs it, the call is forgotten after it.
pub(super) fn call_adapter(
    vault: &VaultHandle,
    side: &AdapterSide<'_>,
    key: &str,
    account: &str,
    operation: &str,
) -> (Result<Value, ExchangeError>, Events) {
    let (found, events) = lookup(vault, key, account);
    let (hash, spec, secret) = match found {
        Ok(found) => found,
        Err(error) => return (Err(error), events),
    };
    let call_id = new_id();
    let until_ms = (side.now_ms)() + CALL_MS;
    side.calls.put(
        &call_id,
        Call {
            secret,
            spec,
            until_ms,
        },
    );
    let mut params = json!({
        "callId": call_id,
        "root": side.root.to_string_lossy(),
        "key": key,
        "hash": hash,
        "operation": operation,
    });
    if let Some(via) = &side.via {
        params["via"] = via.clone();
    }
    let reply = (side.ask)("adapter.call", params, CALL_TIMEOUT);
    side.calls.take(&call_id);
    (reply.map_err(from_sidecar), events)
}

/// The value of a finished operation; a failure as the key check reads it.
pub(super) fn value_of(reply: &Value) -> Result<&Value, ExchangeError> {
    match (reply["outcome"].as_str(), reply["code"].as_str()) {
        (Some("done"), _) => Ok(&reply["value"]),
        (Some("failed"), Some("network" | "proxy")) => Err(ExchangeError::Unreachable),
        (Some("failed"), Some("notAllowed" | "invalid")) => Err(ExchangeError::Refused),
        (Some("failed"), _) => Err(ExchangeError::InvalidKey),
        _ => Err(ExchangeError::Refused),
    }
}

/// Checks the key of an account of an own exchange through the adapter installed under `key`.
pub fn check_adapter_key_with(
    vault: &VaultHandle,
    side: &AdapterSide<'_>,
    key: &str,
    account: &str,
) -> (Result<KeyPermissions, ExchangeError>, Events) {
    let (reply, mut events) = call_adapter(vault, side, key, account, "checkKey");
    let checked = reply.and_then(|reply| value_of(&reply).and_then(rights_of));
    if checked.is_ok() {
        let (_, more) = vault.call(|v| {
            let _ = Plugins::new(v.store_mut().database()).mark_tested(key);
            Ok(())
        });
        events.extend(more);
    }
    (checked, events)
}

/// A node of the built-in exchanges that also runs own exchange adapters (the application's node).
pub struct WithAdapters<'a, N> {
    pub node: &'a N,
    pub side: AdapterSide<'a>,
}

impl<N: ExchangeNode> ExchangeNode for WithAdapters<'_, N> {
    fn check_key(
        &self,
        exchange: ExchangeId,
        account: &str,
    ) -> Result<KeyPermissions, ExchangeError> {
        self.node.check_key(exchange, account)
    }

    fn balances(
        &self,
        exchange: ExchangeId,
        account: &str,
    ) -> Result<Vec<SpotBalance>, ExchangeError> {
        self.node.balances(exchange, account)
    }

    fn deposit_address(
        &self,
        exchange: ExchangeId,
        account: &str,
        coin: &str,
        code: &str,
    ) -> Result<Option<FoundAddress>, ExchangeError> {
        self.node.deposit_address(exchange, account, coin, code)
    }

    fn adapters(&self) -> Option<&AdapterSide<'_>> {
        Some(&self.side)
    }

    fn funding(
        &self,
        exchange: ExchangeId,
        account: &str,
    ) -> Result<Vec<SpotBalance>, ExchangeError> {
        self.node.funding(exchange, account)
    }
}
