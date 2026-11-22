//! The exchange reads as the core asks the sidecar (E01, ADR 0059): `exchange.checkKey` and `exchange.balance` by
//! the account's id; the sidecar has ccxt build the requests and the core signs them (`sign_exchange_request`).
//! Only the id and the exchange go out; every answer is checked here.

use std::time::Duration;

use serde_json::{Value, json};

use super::{ExchangeError, KeyPermissions, SpotBalance};
use crate::sidecar::SidecarError;
use crate::sidecar::rpc::ErrorCode;
use crate::signer::exchange::ExchangeId;

/// How long the core waits for one read: up to two exchange requests, each signed by the core.
pub const EXCHANGE_CALL_TIMEOUT: Duration = Duration::from_secs(45);

pub trait ExchangeNode {
    fn check_key(
        &self,
        exchange: ExchangeId,
        account: &str,
    ) -> Result<KeyPermissions, ExchangeError>;
    fn balances(
        &self,
        exchange: ExchangeId,
        account: &str,
    ) -> Result<Vec<SpotBalance>, ExchangeError>;
}

/// The sidecar as an exchange node. `base_url` points ccxt at a stub exchange or a test network; the application
/// leaves it out, so ccxt uses the exchanges' own hosts.
pub struct SidecarExchanges<F> {
    ask: F,
    base_url: Option<String>,
}

impl<F: Fn(&str, Value) -> Result<Value, SidecarError>> SidecarExchanges<F> {
    pub fn new(ask: F) -> Self {
        Self {
            ask,
            base_url: None,
        }
    }

    pub fn at(ask: F, base_url: &str) -> Self {
        Self {
            ask,
            base_url: Some(base_url.to_owned()),
        }
    }

    fn call(
        &self,
        method: &str,
        exchange: ExchangeId,
        account: &str,
    ) -> Result<Value, ExchangeError> {
        let mut params = json!({"exchange": exchange.as_str(), "account": account});
        if let Some(base_url) = &self.base_url {
            params["baseUrl"] = json!(base_url);
        }
        (self.ask)(method, params).map_err(from_sidecar)
    }
}

fn from_sidecar(error: SidecarError) -> ExchangeError {
    let rpc_code = |rpc: &crate::sidecar::rpc::RpcError| {
        [
            (ErrorCode::ExchangeAuth, ExchangeError::InvalidKey),
            (ErrorCode::ExchangePermission, ExchangeError::NoPermission),
            (ErrorCode::NetworkUnavailable, ExchangeError::Unreachable),
            (ErrorCode::Locked, ExchangeError::Locked),
            (ErrorCode::UnknownAccount, ExchangeError::UnknownAccount),
        ]
        .into_iter()
        .find(|(code, _)| rpc.code == code.code())
        .map_or(ExchangeError::Refused, |(_, error)| error)
    };
    match error {
        SidecarError::Rpc(rpc) => rpc_code(&rpc),
        SidecarError::Timeout | SidecarError::BadReply => ExchangeError::Unreachable,
        SidecarError::Missing
        | SidecarError::Spawn
        | SidecarError::Exited
        | SidecarError::NotRunning
        | SidecarError::Protocol(_)
        | SidecarError::ProtocolMismatch => ExchangeError::SidecarUnavailable,
    }
}

fn optional_flag(value: &Value) -> Result<Option<bool>, ExchangeError> {
    match value {
        Value::Null => Ok(None),
        Value::Bool(flag) => Ok(Some(*flag)),
        _ => Err(ExchangeError::Refused),
    }
}

/// Digits, optionally a point and more digits: how the sidecar writes an exact amount.
fn is_decimal_text(text: &str) -> bool {
    let (whole, fraction) = text.split_once('.').unwrap_or((text, "1"));
    let digits = |part: &str| !part.is_empty() && part.bytes().all(|b| b.is_ascii_digit());
    digits(whole) && digits(fraction)
}

fn balance(value: &Value) -> Option<SpotBalance> {
    let field = |name: &str| value.get(name)?.as_str().map(str::to_owned);
    let (asset, free, locked) = (field("asset")?, field("free")?, field("locked")?);
    let asset_ok =
        !asset.is_empty() && asset.len() <= 32 && asset.bytes().all(|b| b.is_ascii_alphanumeric());
    (asset_ok && is_decimal_text(&free) && is_decimal_text(&locked)).then_some(SpotBalance {
        asset,
        free,
        locked,
    })
}

impl<F: Fn(&str, Value) -> Result<Value, SidecarError>> ExchangeNode for SidecarExchanges<F> {
    fn check_key(
        &self,
        exchange: ExchangeId,
        account: &str,
    ) -> Result<KeyPermissions, ExchangeError> {
        let reply = self.call("exchange.checkKey", exchange, account)?;
        let permissions = reply.get("permissions").ok_or(ExchangeError::Refused)?;
        let read = permissions["read"]
            .as_bool()
            .ok_or(ExchangeError::Refused)?;
        Ok(KeyPermissions {
            read,
            spot: optional_flag(&permissions["spot"])?,
            withdraw: optional_flag(&permissions["withdraw"])?,
        })
    }

    fn balances(
        &self,
        exchange: ExchangeId,
        account: &str,
    ) -> Result<Vec<SpotBalance>, ExchangeError> {
        let reply = self.call("exchange.balance", exchange, account)?;
        let rows = reply
            .get("balances")
            .and_then(Value::as_array)
            .ok_or(ExchangeError::Refused)?;
        rows.iter()
            .map(|row| balance(row).ok_or(ExchangeError::Refused))
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sidecar::rpc::RpcError;

    fn node(
        reply: Result<Value, SidecarError>,
    ) -> SidecarExchanges<impl Fn(&str, Value) -> Result<Value, SidecarError>> {
        SidecarExchanges::at(move |_: &str, _| reply.clone(), "http://127.0.0.1:1")
    }

    #[test]
    fn protocol_refusals_become_the_kinds_of_criterion_2() {
        let rpc = |code: ErrorCode| Err(SidecarError::Rpc(RpcError::new(code)));
        for (code, error) in [
            (ErrorCode::ExchangeAuth, ExchangeError::InvalidKey),
            (ErrorCode::ExchangePermission, ExchangeError::NoPermission),
            (ErrorCode::NetworkUnavailable, ExchangeError::Unreachable),
            (ErrorCode::HostNotAllowed, ExchangeError::Refused),
            (ErrorCode::OperationNotAllowed, ExchangeError::Refused),
        ] {
            assert_eq!(node(rpc(code)).check_key(ExchangeId::Okx, "a"), Err(error));
        }
        let gone = node(Err(SidecarError::NotRunning)).balances(ExchangeId::Okx, "a");
        assert_eq!(gone, Err(ExchangeError::SidecarUnavailable));
    }

    #[test]
    fn answers_are_checked() {
        let good = json!({"balances": [{"asset": "BTC", "free": "0.5", "locked": "0"}]});
        assert_eq!(
            node(Ok(good))
                .balances(ExchangeId::Gate, "a")
                .map(|b| b.len()),
            Ok(1)
        );
        for bad in [
            json!({"balances": [{"asset": "BTC", "free": 0.5, "locked": "0"}]}),
            json!({"balances": [{"asset": "BTC", "free": "1e5", "locked": "0"}]}),
            json!({"balances": [{"asset": "B C", "free": "1", "locked": "0"}]}),
            json!({"balances": {}}),
        ] {
            assert_eq!(
                node(Ok(bad)).balances(ExchangeId::Gate, "a"),
                Err(ExchangeError::Refused)
            );
        }
        let unknown = json!({"permissions": {"read": true, "spot": null, "withdraw": null}});
        let permissions = node(Ok(unknown))
            .check_key(ExchangeId::Htx, "a")
            .expect("reads");
        assert_eq!(permissions.spot, None);
        let wrong = json!({"permissions": {"read": true, "spot": "yes", "withdraw": null}});
        assert_eq!(
            node(Ok(wrong)).check_key(ExchangeId::Htx, "a"),
            Err(ExchangeError::Refused)
        );
    }
}
