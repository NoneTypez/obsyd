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
    /// The deposit address of the account in one network (E05): `coin` and the unified ccxt `code` of the network;
    /// `None` when the exchange holds none there.
    fn deposit_address(
        &self,
        _exchange: ExchangeId,
        _account: &str,
        _coin: &str,
        _code: &str,
    ) -> Result<Option<FoundAddress>, ExchangeError> {
        Err(ExchangeError::Refused)
    }
    /// What runs own exchange adapters (E09): none unless the application gives it.
    fn adapters(&self) -> Option<&super::AdapterSide<'_>> {
        None
    }
    /// The balances of the funding account (E10): OKX and KuCoin keep one apart from the trading account.
    fn funding(
        &self,
        _exchange: ExchangeId,
        _account: &str,
    ) -> Result<Vec<SpotBalance>, ExchangeError> {
        Err(ExchangeError::Refused)
    }
}

/// An address an exchange gave, before the core checks its form.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FoundAddress {
    pub address: String,
    pub memo: Option<String>,
}

/// The longest address and memo the core takes from an answer.
const ADDRESS_MAX: usize = 128;
const MEMO_MAX: usize = 64;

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
        self.call_with(
            method,
            json!({"exchange": exchange.as_str(), "account": account}),
        )
    }

    fn call_with(&self, method: &str, mut params: Value) -> Result<Value, ExchangeError> {
        if let Some(base_url) = &self.base_url {
            params["baseUrl"] = json!(base_url);
        }
        (self.ask)(method, params).map_err(from_sidecar)
    }
}

pub(super) fn from_sidecar(error: SidecarError) -> ExchangeError {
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

/// `{address, memo}` of `exchange.depositAddress`: text of a sane length or null.
fn found_address(reply: &Value) -> Result<Option<FoundAddress>, ExchangeError> {
    let text = |name: &str, max: usize| match &reply[name] {
        Value::Null => Ok(None),
        Value::String(text) if !text.is_empty() && text.chars().count() <= max => {
            Ok(Some(text.clone()))
        }
        _ => Err(ExchangeError::Refused),
    };
    let (address, memo) = (text("address", ADDRESS_MAX)?, text("memo", MEMO_MAX)?);
    Ok(address.map(|address| FoundAddress { address, memo }))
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

/// The `balances` rows of a balance answer.
fn balances_of(reply: &Value) -> Result<Vec<SpotBalance>, ExchangeError> {
    let rows = reply
        .get("balances")
        .and_then(Value::as_array)
        .ok_or(ExchangeError::Refused)?;
    rows.iter()
        .map(|row| balance(row).ok_or(ExchangeError::Refused))
        .collect()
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
        balances_of(&self.call("exchange.balance", exchange, account)?)
    }

    fn funding(
        &self,
        exchange: ExchangeId,
        account: &str,
    ) -> Result<Vec<SpotBalance>, ExchangeError> {
        balances_of(&self.call("exchange.fundingBalance", exchange, account)?)
    }

    fn deposit_address(
        &self,
        exchange: ExchangeId,
        account: &str,
        coin: &str,
        code: &str,
    ) -> Result<Option<FoundAddress>, ExchangeError> {
        let params = json!({"exchange": exchange.as_str(), "account": account, "coin": coin, "network": code});
        found_address(&self.call_with("exchange.depositAddress", params)?)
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
    fn a_deposit_address_answer_is_checked() {
        let ask =
            |reply: Value| node(Ok(reply)).deposit_address(ExchangeId::Okx, "a", "ETH", "ARBONE");
        let found = ask(json!({"address": "0xfictional", "memo": null})).expect("reads");
        assert_eq!(
            found,
            Some(FoundAddress {
                address: "0xfictional".into(),
                memo: None
            })
        );
        assert_eq!(ask(json!({"address": null, "memo": null})), Ok(None));
        assert_eq!(
            ask(json!({"address": 7, "memo": null})),
            Err(ExchangeError::Refused)
        );
        assert_eq!(
            ask(json!({"address": "x".repeat(129), "memo": null})),
            Err(ExchangeError::Refused)
        );
        assert_eq!(
            ask(json!({"address": "x", "memo": "y".repeat(65)})),
            Err(ExchangeError::Refused)
        );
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
