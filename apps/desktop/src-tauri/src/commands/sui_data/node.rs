//! Sui data as the core asks the sidecar (N07, ADR 0058). Every answer is checked here: amounts are digits that fit a
//! u128 (a change carries a minus), the gas fits an i64, lists have the asked length, a coin change names an asked
//! coin type, digests are base58 of 32 bytes, a cursor is short base64 text. Anything else counts as a network failure.

use serde_json::{Value, json};

use crate::commands::evm_chains::node::from_sidecar;
use crate::commands::{NodeError, SidecarNode};
use crate::sidecar::SidecarError;

/// What one listed coin did in a transaction of the wallet, in its units.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SuiCoinChange {
    /// The coin type as the list writes it.
    pub coin: String,
    pub change: i128,
}

/// What one transaction did to the wallet, summed for it by the sidecar.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SuiTx {
    /// The transaction digest, base58.
    pub digest: String,
    /// Seconds.
    pub time: u64,
    pub failed: bool,
    /// The net gas in MIST when the wallet was the gas owner: computation and storage less the storage rebate, so it
    /// can be negative.
    pub gas: Option<i128>,
    /// The wallet's SUI change in MIST, the gas included.
    pub sui: i128,
    pub coins: Vec<SuiCoinChange>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SuiPage {
    pub items: Vec<SuiTx>,
    /// The cursor of the next (older) page, `None` on the last one.
    pub next: Option<String>,
}

/// SUI and the units of each asked coin, per wallet in the order asked.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SuiBalances {
    pub sui: Vec<u128>,
    pub coins: Vec<Vec<u128>>,
}

pub trait SuiNode {
    /// The chain identifier of the service's network: it answers, and says which network it is.
    fn sui_network(&self, api_url: &str) -> Result<String, NodeError>;
    /// SUI and the listed coins of each address.
    fn sui_balances(
        &self,
        api_url: &str,
        addresses: &[String],
        coins: &[String],
    ) -> Result<SuiBalances, NodeError>;
    /// One page of the wallet's transactions, newest first, from the cursor (the newest page without one).
    fn sui_history(
        &self,
        api_url: &str,
        address: &str,
        coins: &[String],
        cursor: Option<&str>,
    ) -> Result<SuiPage, NodeError>;
}

/// u128::MAX has 39 digits.
const MAX_DIGITS: usize = 39;
const BASE58: &str = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const LONGEST_CURSOR: usize = 512;

fn units(value: Option<&Value>) -> Result<u128, NodeError> {
    let text = value.and_then(Value::as_str).ok_or(NodeError::Network)?;
    let fits =
        !text.is_empty() && text.len() <= MAX_DIGITS && text.bytes().all(|b| b.is_ascii_digit());
    fits.then(|| text.parse().ok())
        .flatten()
        .ok_or(NodeError::Network)
}

fn signed(value: Option<&Value>) -> Result<i128, NodeError> {
    let text = value.and_then(Value::as_str).ok_or(NodeError::Network)?;
    let negative = text.starts_with('-');
    let magnitude = units(Some(&Value::from(text.trim_start_matches('-'))))?;
    let magnitude = i128::try_from(magnitude).map_err(|_| NodeError::Network)?;
    Ok(if negative { -magnitude } else { magnitude })
}

fn digest(value: Option<&Value>) -> Result<String, NodeError> {
    let text = value.and_then(Value::as_str).ok_or(NodeError::Network)?;
    let fits = (32..=44).contains(&text.len()) && text.chars().all(|c| BASE58.contains(c));
    fits.then(|| text.to_owned()).ok_or(NodeError::Network)
}

fn cursor(value: Option<&Value>) -> Result<Option<String>, NodeError> {
    match value {
        None | Some(Value::Null) => Ok(None),
        Some(other) => {
            let text = other.as_str().ok_or(NodeError::Network)?;
            let fits = !text.is_empty()
                && text.len() <= LONGEST_CURSOR
                && text
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"+/=_-".contains(&b));
            fits.then(|| Some(text.to_owned()))
                .ok_or(NodeError::Network)
        }
    }
}

fn gas(value: Option<&Value>) -> Result<Option<i128>, NodeError> {
    match value {
        Some(Value::Null) => Ok(None),
        other => {
            let gas = signed(other)?;
            i64::try_from(gas).map_err(|_| NodeError::Network)?;
            Ok(Some(gas))
        }
    }
}

fn coin_change(value: &Value, coins: &[String]) -> Result<SuiCoinChange, NodeError> {
    let coin = value.get("coin").and_then(Value::as_str);
    let coin = coins
        .iter()
        .find(|asked| Some(asked.as_str()) == coin)
        .ok_or(NodeError::Network)?;
    Ok(SuiCoinChange {
        coin: coin.clone(),
        change: signed(value.get("change"))?,
    })
}

fn tx(value: &Value, coins: &[String]) -> Result<SuiTx, NodeError> {
    let changes = value
        .get("coins")
        .and_then(Value::as_array)
        .ok_or(NodeError::Network)?;
    Ok(SuiTx {
        digest: digest(value.get("digest"))?,
        time: value
            .get("time")
            .and_then(Value::as_u64)
            .ok_or(NodeError::Network)?,
        failed: value
            .get("failed")
            .and_then(Value::as_bool)
            .ok_or(NodeError::Network)?,
        gas: gas(value.get("gas"))?,
        sui: signed(value.get("sui"))?,
        coins: changes
            .iter()
            .map(|c| coin_change(c, coins))
            .collect::<Result<_, _>>()?,
    })
}

fn amounts(value: Option<&Value>, length: usize) -> Result<Vec<u128>, NodeError> {
    value
        .and_then(Value::as_array)
        .filter(|list| list.len() == length)
        .ok_or(NodeError::Network)?
        .iter()
        .map(|v| units(Some(v)))
        .collect()
}

/// The SUI and listed coins of each wallet, in the order asked.
pub(crate) fn balances(
    reply: &Value,
    wallets: usize,
    coins: usize,
) -> Result<SuiBalances, NodeError> {
    let held = reply
        .get("coins")
        .and_then(Value::as_array)
        .filter(|list| list.len() == wallets)
        .ok_or(NodeError::Network)?;
    Ok(SuiBalances {
        sui: amounts(reply.get("sui"), wallets)?,
        coins: held
            .iter()
            .map(|wallet| amounts(Some(wallet), coins))
            .collect::<Result<_, _>>()?,
    })
}

impl<F: Fn(&str, Value) -> Result<Value, SidecarError>> SuiNode for SidecarNode<F> {
    fn sui_network(&self, api_url: &str) -> Result<String, NodeError> {
        let reply = (self.0)("sui.network", json!({ "apiUrl": api_url })).map_err(from_sidecar)?;
        reply
            .get("chain")
            .and_then(Value::as_str)
            .map(str::to_owned)
            .ok_or(NodeError::Network)
    }

    fn sui_balances(
        &self,
        api_url: &str,
        addresses: &[String],
        coins: &[String],
    ) -> Result<SuiBalances, NodeError> {
        let params = json!({ "apiUrl": api_url, "addresses": addresses, "coins": coins });
        let reply = (self.0)("sui.balances", params).map_err(from_sidecar)?;
        balances(&reply, addresses.len(), coins.len())
    }

    fn sui_history(
        &self,
        api_url: &str,
        address: &str,
        coins: &[String],
        cursor_at: Option<&str>,
    ) -> Result<SuiPage, NodeError> {
        let params =
            json!({ "apiUrl": api_url, "address": address, "coins": coins, "cursor": cursor_at });
        let reply = (self.0)("sui.history", params).map_err(from_sidecar)?;
        let items = reply
            .get("items")
            .and_then(Value::as_array)
            .ok_or(NodeError::Network)?;
        Ok(SuiPage {
            items: items
                .iter()
                .map(|item| tx(item, coins))
                .collect::<Result<_, _>>()?,
            next: cursor(reply.get("next"))?,
        })
    }
}
