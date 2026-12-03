//! `prices.current` as the core asks the sidecar (D01, ADR 0039). The reply is checked here: a price, a change and
//! a confidence are text (the number as written), the time of a price whole seconds (Q52), a coin the core did not
//! ask about is dropped. Anything else is a network
//! failure.

use serde_json::{Value, json};

use super::{PriceNode, Quote};
use crate::commands::evm_chains::node::from_sidecar;
use crate::commands::{NodeError, SidecarNode};
use crate::sidecar::SidecarError;

/// A field the sidecar may leave empty; when it is there it is text.
fn optional_text(value: &Value, field: &str) -> Result<Option<String>, NodeError> {
    match value.get(field) {
        None | Some(Value::Null) => Ok(None),
        Some(Value::String(text)) => Ok(Some(text.clone())),
        Some(_) => Err(NodeError::Network),
    }
}

fn quote(value: &Value) -> Result<Quote, NodeError> {
    let price = value
        .get("price")
        .and_then(Value::as_str)
        .ok_or(NodeError::Network)?;
    let timestamp = match value.get("timestamp") {
        None | Some(Value::Null) => None,
        Some(seconds) => Some(seconds.as_u64().ok_or(NodeError::Network)?),
    };
    Ok(Quote {
        price: price.to_owned(),
        change_24h: optional_text(value, "change24h")?,
        confidence: optional_text(value, "confidence")?,
        timestamp,
        symbol: optional_text(value, "symbol")?,
    })
}

pub(super) fn prices_reply(
    reply: &Value,
    coins: &[String],
) -> Result<Vec<(String, Quote)>, NodeError> {
    let listed = reply
        .get("prices")
        .and_then(Value::as_object)
        .ok_or(NodeError::Network)?;
    coins
        .iter()
        .filter_map(|coin| {
            listed
                .get(coin)
                .map(|value| Ok((coin.clone(), quote(value)?)))
        })
        .collect()
}

impl<F: Fn(&str, Value) -> Result<Value, SidecarError>> PriceNode for SidecarNode<F> {
    fn prices(&self, api_url: &str, coins: &[String]) -> Result<Vec<(String, Quote)>, NodeError> {
        let params = json!({ "apiUrl": api_url, "coins": coins });
        let reply = (self.0)("prices.current", params).map_err(from_sidecar)?;
        prices_reply(&reply, coins)
    }
}
