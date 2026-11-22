//! Cosmos data as the core asks the sidecar (N06, ADR 0057). Every answer is checked here: uatom are digits that fit a
//! u128 (a change carries a minus), a fee fits a u64, lists have the asked length, hashes are 64 hex digits, the next
//! page is the one after the asked one up to the last page a refresh reads. Anything else counts as a network failure.

use serde_json::{Value, json};

use super::history::MAX_PAGES;
use crate::commands::evm_chains::node::from_sidecar;
use crate::commands::{NodeError, SidecarNode};
use crate::sidecar::SidecarError;

/// The two feeds of a wallet: the transactions where it spent uatom (its own, fees included) and those where it
/// received some.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Feed {
    Spent,
    Received,
}

impl Feed {
    pub const BOTH: [Self; 2] = [Self::Spent, Self::Received];

    fn name(self) -> &'static str {
        match self {
            Self::Spent => "spent",
            Self::Received => "received",
        }
    }
}

/// What one transaction did to the wallet, summed for it by the sidecar.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CosmosTx {
    /// The transaction hash, 64 lower-case hex digits.
    pub hash: String,
    /// Seconds.
    pub time: u64,
    pub failed: bool,
    /// The fee the wallet paid in uatom, when it paid one.
    pub fee: Option<u64>,
    /// The wallet's change in uatom, the fee left out.
    pub atom: i128,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CosmosPage {
    pub items: Vec<CosmosTx>,
    /// The next page number, `None` on the last one.
    pub next: Option<u32>,
}

pub trait CosmosNode {
    /// The chain id of the node's network: it answers, and says which network it is.
    fn cosmos_network(&self, api_url: &str) -> Result<String, NodeError>;
    /// The uatom of each account, in the order asked.
    fn cosmos_balances(&self, api_url: &str, addresses: &[String]) -> Result<Vec<u128>, NodeError>;
    /// One page (from 1) of one feed of the wallet, newest first, summed per transaction.
    fn cosmos_history(
        &self,
        api_url: &str,
        address: &str,
        feed: Feed,
        page: u32,
    ) -> Result<CosmosPage, NodeError>;
}

/// u128::MAX has 39 digits.
const MAX_DIGITS: usize = 39;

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

fn hash(value: Option<&Value>) -> Result<String, NodeError> {
    let text = value.and_then(Value::as_str).ok_or(NodeError::Network)?;
    let fits = text.len() == 64 && text.bytes().all(|b| b.is_ascii_hexdigit());
    fits.then(|| text.to_ascii_lowercase())
        .ok_or(NodeError::Network)
}

fn tx(value: &Value) -> Result<CosmosTx, NodeError> {
    let fee = match value.get("fee") {
        Some(Value::Null) => None,
        other => Some(u64::try_from(units(other)?).map_err(|_| NodeError::Network)?),
    };
    Ok(CosmosTx {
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
        atom: signed(value.get("atom"))?,
    })
}

fn next_page(value: Option<&Value>, asked: u32) -> Result<Option<u32>, NodeError> {
    match value {
        None | Some(Value::Null) => Ok(None),
        Some(other) => other
            .as_u64()
            .and_then(|n| u32::try_from(n).ok())
            .filter(|n| *n == asked + 1 && *n as usize <= MAX_PAGES)
            .map(Some)
            .ok_or(NodeError::Network),
    }
}

impl<F: Fn(&str, Value) -> Result<Value, SidecarError>> CosmosNode for SidecarNode<F> {
    fn cosmos_network(&self, api_url: &str) -> Result<String, NodeError> {
        let reply =
            (self.0)("cosmos.network", json!({ "apiUrl": api_url })).map_err(from_sidecar)?;
        reply
            .get("network")
            .and_then(Value::as_str)
            .map(str::to_owned)
            .ok_or(NodeError::Network)
    }

    fn cosmos_balances(&self, api_url: &str, addresses: &[String]) -> Result<Vec<u128>, NodeError> {
        let params = json!({ "apiUrl": api_url, "addresses": addresses });
        let reply = (self.0)("cosmos.balances", params).map_err(from_sidecar)?;
        reply
            .get("uatom")
            .and_then(Value::as_array)
            .filter(|list| list.len() == addresses.len())
            .ok_or(NodeError::Network)?
            .iter()
            .map(|v| units(Some(v)))
            .collect()
    }

    fn cosmos_history(
        &self,
        api_url: &str,
        address: &str,
        feed: Feed,
        page: u32,
    ) -> Result<CosmosPage, NodeError> {
        let params =
            json!({ "apiUrl": api_url, "address": address, "feed": feed.name(), "page": page });
        let reply = (self.0)("cosmos.history", params).map_err(from_sidecar)?;
        let items = reply
            .get("items")
            .and_then(Value::as_array)
            .ok_or(NodeError::Network)?;
        Ok(CosmosPage {
            items: items.iter().map(tx).collect::<Result<_, _>>()?,
            next: next_page(reply.get("next"), page)?,
        })
    }
}
