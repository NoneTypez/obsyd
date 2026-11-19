//! `prices.current` as the core asks the sidecar (D01, ADR 0039). The reply is checked here: a price and a change
//! are text (the number as written), a coin the core did not ask about is dropped. Anything else is a network
//! failure.

use serde_json::{Value, json};

use super::{PriceNode, Quote};
use crate::commands::evm_chains::node::from_sidecar;
use crate::commands::{NodeError, SidecarNode};
use crate::sidecar::SidecarError;

fn quote(value: &Value) -> Result<Quote, NodeError> {
    let price = value
        .get("price")
        .and_then(Value::as_str)
        .ok_or(NodeError::Network)?;
    let change_24h = match value.get("change24h") {
        None | Some(Value::Null) => None,
        Some(Value::String(text)) => Some(text.clone()),
        Some(_) => return Err(NodeError::Network),
    };
    Ok(Quote {
        price: price.to_owned(),
        change_24h,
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
