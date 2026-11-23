//! The exchange as the spot flows ask it (E07): the rules and last price of a pair (`exchange.market`, public)
//! and one order inside a run (`exchange.order`, signed by the core). Only ids, the symbol and decimal text go out.

use std::time::Duration;

use serde_json::{Value, json};

use super::SpotError;
use super::math::{Amount, parse};
use crate::sidecar::SidecarError;
use crate::sidecar::rpc::ErrorCode;
use crate::signer::exchange::ExchangeId;

/// How long the core waits for one order or one market read.
pub const SPOT_CALL_TIMEOUT: Duration = Duration::from_secs(30);

/// The rules of one pair and its last price, exact.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MarketRules {
    pub min_qty: Amount,
    pub qty_step: Amount,
    pub min_notional: Amount,
    pub price_step: Amount,
    pub last: Amount,
}

/// One order for the sidecar: the amount is what the exchange's field takes (the quote amount of a Gate buy).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SpotOrderCall {
    pub exchange: ExchangeId,
    pub account: String,
    pub run: String,
    pub symbol: String,
    pub side: &'static str,
    pub kind: &'static str,
    pub amount: String,
    pub price: Option<String>,
    pub client_id: String,
}

pub trait SpotNode {
    fn market(&self, exchange: ExchangeId, symbol: &str) -> Result<MarketRules, SpotError>;
    /// Places the order; `true` when the exchange says it filled.
    fn order(&self, call: &SpotOrderCall) -> Result<bool, SpotError>;
}

pub struct SidecarSpot<F> {
    ask: F,
    base_url: Option<String>,
}

impl<F: Fn(&str, Value) -> Result<Value, SidecarError>> SidecarSpot<F> {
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

    fn call(&self, method: &str, mut params: Value) -> Result<Value, SpotError> {
        if let Some(base_url) = &self.base_url {
            params["baseUrl"] = json!(base_url);
        }
        (self.ask)(method, params).map_err(from_sidecar)
    }
}

fn from_sidecar(error: SidecarError) -> SpotError {
    match error {
        SidecarError::Rpc(rpc) => match rpc.code {
            code if code == ErrorCode::ExchangeRefused.code() => SpotError::Rejected,
            code if code == ErrorCode::NetworkUnavailable.code() => SpotError::Unreachable,
            code if code == ErrorCode::Locked.code() => SpotError::Locked,
            code if code == ErrorCode::OperationNotAllowed.code() => SpotError::Unsupported,
            _ => SpotError::Refused,
        },
        SidecarError::Timeout | SidecarError::BadReply => SpotError::Unreachable,
        _ => SpotError::SidecarUnavailable,
    }
}

fn amount(reply: &Value, name: &str) -> Result<Amount, SpotError> {
    reply[name]
        .as_str()
        .and_then(parse)
        .ok_or(SpotError::Unreachable)
}

impl<F: Fn(&str, Value) -> Result<Value, SidecarError>> SpotNode for SidecarSpot<F> {
    fn market(&self, exchange: ExchangeId, symbol: &str) -> Result<MarketRules, SpotError> {
        let params = json!({"exchange": exchange.as_str(), "symbol": symbol});
        let reply = self.call("exchange.market", params)?;
        Ok(MarketRules {
            min_qty: amount(&reply, "minQty")?,
            qty_step: amount(&reply, "qtyStep")?,
            min_notional: amount(&reply, "minNotional")?,
            price_step: amount(&reply, "priceStep")?,
            last: amount(&reply, "last")?,
        })
    }

    fn order(&self, call: &SpotOrderCall) -> Result<bool, SpotError> {
        let mut order = json!({
            "symbol": call.symbol,
            "side": call.side,
            "kind": call.kind,
            "amount": call.amount,
            "clientId": call.client_id,
        });
        if let Some(price) = &call.price {
            order["price"] = json!(price);
        }
        let params = json!({
            "exchange": call.exchange.as_str(),
            "account": call.account,
            "run": call.run,
            "order": order,
        });
        let reply = self.call("exchange.order", params)?;
        match reply["status"].as_str() {
            Some("filled") => Ok(true),
            Some("placed") => Ok(false),
            _ => Err(SpotError::Unreachable),
        }
    }
}
