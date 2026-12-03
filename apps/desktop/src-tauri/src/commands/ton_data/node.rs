//! TON data as the core asks the sidecar (N05, ADR 0056). Every answer is checked here: nanotons are digits that fit
//! a u64, jetton units a u128 (a jetton may mint more than a u64), changes carry a minus, lists have the asked
//! lengths, masters are raw addresses, trace hashes 64 hex digits, a cursor plain base64. Anything else counts as a
//! network failure.

use serde_json::{Value, json};

use crate::commands::evm_chains::node::from_sidecar;
use crate::commands::{NodeError, SidecarNode};
use crate::sidecar::SidecarError;
use crate::signer::ton::TonAddress;

/// Nanotons and jetton units per wallet, in the order of the question; `tokens[i][j]` is master `j` of wallet `i`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TonBalances {
    pub native: Vec<u128>,
    pub tokens: Vec<Vec<u128>>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TonTokenChange {
    /// The jetton master, raw (`0:<hex>`, lower case).
    pub master: String,
    /// The decimals the API knows for the master, if any.
    pub decimals: Option<u32>,
    /// Units the wallet gained (or lost, below zero).
    pub change: i128,
}

/// What one trace did to the wallet, summed for it by the sidecar.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TonTx {
    /// The normalized hash of the trace's external message, 64 hex digits.
    pub hash: String,
    /// Seconds.
    pub time: u64,
    pub failed: bool,
    /// The fees of the wallet's own transactions in nanotons, when it had any.
    pub fee: Option<u64>,
    /// The wallet's change in nanotons, fees left out.
    pub ton: i128,
    pub tokens: Vec<TonTokenChange>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TonPage {
    pub items: Vec<TonTx>,
    /// The cursor of the next page, `None` on the last one.
    pub next: Option<String>,
}

pub trait TonNode {
    /// The global id of the API's network: it answers, and says which network it is.
    fn network(&self, api_url: &str) -> Result<i64, NodeError>;
    fn ton_balances(
        &self,
        api_url: &str,
        addresses: &[String],
        masters: &[String],
    ) -> Result<TonBalances, NodeError>;
    /// One page of the wallet's actions feed, summed per trace.
    fn ton_history(
        &self,
        api_url: &str,
        address: &str,
        cursor: Option<&str>,
    ) -> Result<TonPage, NodeError>;
}

/// u128::MAX has 39 digits.
const MAX_DIGITS: usize = 39;
const CURSOR_LONGEST: usize = 512;

fn signed(value: Option<&Value>) -> Result<i128, NodeError> {
    let text = value.and_then(Value::as_str).ok_or(NodeError::Network)?;
    let digits = text.strip_prefix('-').unwrap_or(text);
    let fits = !digits.is_empty()
        && digits.len() <= MAX_DIGITS
        && digits.bytes().all(|b| b.is_ascii_digit());
    let value: u128 = fits
        .then(|| digits.parse().ok())
        .flatten()
        .ok_or(NodeError::Network)?;
    let value = i128::try_from(value).map_err(|_| NodeError::Network)?;
    Ok(if text.starts_with('-') { -value } else { value })
}

fn units(value: Option<&Value>) -> Result<u128, NodeError> {
    let text = value.and_then(Value::as_str).ok_or(NodeError::Network)?;
    let fits =
        !text.is_empty() && text.len() <= MAX_DIGITS && text.bytes().all(|b| b.is_ascii_digit());
    fits.then(|| text.parse().ok())
        .flatten()
        .ok_or(NodeError::Network)
}

fn nanotons(value: Option<&Value>) -> Result<u64, NodeError> {
    u64::try_from(units(value)?).map_err(|_| NodeError::Network)
}

fn master(value: Option<&Value>) -> Result<String, NodeError> {
    let text = value.and_then(Value::as_str).ok_or(NodeError::Network)?;
    match TonAddress::parse(text) {
        Ok(address) if text.contains(':') => Ok(address.raw()),
        _ => Err(NodeError::Network),
    }
}

fn hash(value: Option<&Value>) -> Result<String, NodeError> {
    let text = value.and_then(Value::as_str).ok_or(NodeError::Network)?;
    let fits = text.len() == 64 && text.bytes().all(|b| b.is_ascii_hexdigit());
    fits.then(|| text.to_ascii_lowercase())
        .ok_or(NodeError::Network)
}

fn cursor(value: Option<&Value>) -> Result<Option<String>, NodeError> {
    let text = match value {
        None | Some(Value::Null) => return Ok(None),
        Some(other) => other.as_str().ok_or(NodeError::Network)?,
    };
    let plain = |b: u8| b.is_ascii_alphanumeric() || b"-_+/=".contains(&b);
    let fits = !text.is_empty() && text.len() <= CURSOR_LONGEST && text.bytes().all(plain);
    fits.then(|| Some(text.to_owned()))
        .ok_or(NodeError::Network)
}

fn token_change(value: &Value) -> Result<TonTokenChange, NodeError> {
    let decimals = match value.get("decimals") {
        None | Some(Value::Null) => None,
        Some(other) => Some(
            other
                .as_u64()
                .filter(|d| *d <= 255)
                .ok_or(NodeError::Network)? as u32,
        ),
    };
    Ok(TonTokenChange {
        master: master(value.get("master"))?,
        decimals,
        change: signed(value.get("change"))?,
    })
}

fn tx(value: &Value) -> Result<TonTx, NodeError> {
    let fee = match value.get("fee") {
        Some(Value::Null) => None,
        other => Some(nanotons(other)?),
    };
    let tokens = value.get("tokens").and_then(Value::as_array);
    Ok(TonTx {
        hash: hash(value.get("hash"))?,
        time: value
            .get("time")
            .and_then(Value::as_u64)
            .ok_or(NodeError::Network)?,
        failed: value
            .get("failed")
            .and_then(Value::as_bool)
            .ok_or(NodeError::Network)?,
        fee,
        ton: signed(value.get("ton"))?,
        tokens: tokens
            .ok_or(NodeError::Network)?
            .iter()
            .map(token_change)
            .collect::<Result<_, _>>()?,
    })
}

fn array(value: Option<&Value>, length: usize) -> Result<&Vec<Value>, NodeError> {
    value
        .and_then(Value::as_array)
        .filter(|list| list.len() == length)
        .ok_or(NodeError::Network)
}

pub(crate) fn balances(
    reply: &Value,
    wallets: usize,
    masters: usize,
) -> Result<TonBalances, NodeError> {
    let native = array(reply.get("native"), wallets)?;
    let tokens = array(reply.get("tokens"), wallets)?;
    Ok(TonBalances {
        native: native
            .iter()
            .map(|v| nanotons(Some(v)).map(u128::from))
            .collect::<Result<_, _>>()?,
        tokens: tokens
            .iter()
            .map(|held| {
                let held = array(Some(held), masters)?;
                held.iter().map(|v| units(Some(v))).collect()
            })
            .collect::<Result<_, _>>()?,
    })
}

impl<F: Fn(&str, Value) -> Result<Value, SidecarError>> TonNode for SidecarNode<F> {
    fn network(&self, api_url: &str) -> Result<i64, NodeError> {
        let reply = (self.0)("ton.network", json!({ "apiUrl": api_url })).map_err(from_sidecar)?;
        reply
            .get("globalId")
            .and_then(Value::as_i64)
            .ok_or(NodeError::Network)
    }

    fn ton_balances(
        &self,
        api_url: &str,
        addresses: &[String],
        masters: &[String],
    ) -> Result<TonBalances, NodeError> {
        let params = json!({ "apiUrl": api_url, "addresses": addresses, "masters": masters });
        let reply = (self.0)("ton.balances", params).map_err(from_sidecar)?;
        balances(&reply, addresses.len(), masters.len())
    }

    fn ton_history(
        &self,
        api_url: &str,
        address: &str,
        cursor_at: Option<&str>,
    ) -> Result<TonPage, NodeError> {
        let params = json!({ "apiUrl": api_url, "address": address, "cursor": cursor_at });
        let reply = (self.0)("ton.history", params).map_err(from_sidecar)?;
        let items = reply
            .get("items")
            .and_then(Value::as_array)
            .ok_or(NodeError::Network)?;
        Ok(TonPage {
            items: items.iter().map(tx).collect::<Result<_, _>>()?,
            next: cursor(reply.get("next"))?,
        })
    }
}
