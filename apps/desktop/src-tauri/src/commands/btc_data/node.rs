//! Bitcoin data as the core asks the sidecar (N03, ADR 0054). Every answer is checked here: sums are satoshi digits
//! that fit the supply, lists have the asked lengths, a txid is 64 lower-case hex digits, a confirmed transaction has
//! a time. Anything else counts as a network failure.

use serde_json::{Value, json};

use crate::commands::evm_chains::node::from_sidecar;
use crate::commands::{NodeError, SidecarNode};
use crate::sidecar::SidecarError;

/// The four sums Esplora keeps for an address, in satoshi.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct BtcSums {
    pub funded: u64,
    pub spent: u64,
    pub mempool_funded: u64,
    pub mempool_spent: u64,
}

impl BtcSums {
    /// What the address holds with the mempool counted; `None` when the sums do not add up.
    pub fn total(&self) -> Option<u64> {
        self.funded
            .checked_add(self.mempool_funded)?
            .checked_sub(self.spent.checked_add(self.mempool_spent)?)
    }
}

/// A transaction of the wallet, summed for it by the sidecar.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BtcTx {
    pub txid: String,
    pub confirmed: bool,
    /// The block time in seconds; `None` while in the mempool.
    pub time: Option<u64>,
    pub fee: u64,
    /// Outputs paid to the wallet.
    pub received: u64,
    /// Inputs the wallet spent.
    pub spent: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BtcPage {
    pub items: Vec<BtcTx>,
    /// The last confirmed txid of a full page: where the next page starts.
    pub next: Option<String>,
}

pub trait BitcoinNode {
    /// The height of the newest block: the explorer answers.
    fn tip(&self, api_url: &str) -> Result<u64, NodeError>;
    fn btc_balances(&self, api_url: &str, addresses: &[String]) -> Result<Vec<BtcSums>, NodeError>;
    fn btc_history(
        &self,
        api_url: &str,
        address: &str,
        after: Option<&str>,
    ) -> Result<BtcPage, NodeError>;
}

/// 21 million coins are 2.1 × 10^15 satoshi: 16 digits.
const MAX_DIGITS: usize = 16;

fn sats(value: Option<&Value>) -> Result<u64, NodeError> {
    let text = value.and_then(Value::as_str).ok_or(NodeError::Network)?;
    let fits =
        !text.is_empty() && text.len() <= MAX_DIGITS && text.bytes().all(|b| b.is_ascii_digit());
    fits.then(|| text.parse().ok())
        .flatten()
        .ok_or(NodeError::Network)
}

pub(super) fn is_txid(text: &str) -> bool {
    text.len() == 64 && text.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

fn txid(value: Option<&Value>) -> Result<String, NodeError> {
    let text = value.and_then(Value::as_str).ok_or(NodeError::Network)?;
    is_txid(text)
        .then(|| text.to_owned())
        .ok_or(NodeError::Network)
}

fn sums(value: &Value) -> Result<BtcSums, NodeError> {
    Ok(BtcSums {
        funded: sats(value.get("funded"))?,
        spent: sats(value.get("spent"))?,
        mempool_funded: sats(value.get("mempoolFunded"))?,
        mempool_spent: sats(value.get("mempoolSpent"))?,
    })
}

fn tx(value: &Value) -> Result<BtcTx, NodeError> {
    let confirmed = value
        .get("confirmed")
        .and_then(Value::as_bool)
        .ok_or(NodeError::Network)?;
    let time = match (confirmed, value.get("time")) {
        (true, Some(time)) => Some(time.as_u64().ok_or(NodeError::Network)?),
        (false, Some(Value::Null)) => None,
        _ => return Err(NodeError::Network),
    };
    Ok(BtcTx {
        txid: txid(value.get("txid"))?,
        confirmed,
        time,
        fee: sats(value.get("fee"))?,
        received: sats(value.get("received"))?,
        spent: sats(value.get("spent"))?,
    })
}

fn page(reply: &Value) -> Result<BtcPage, NodeError> {
    let items = reply
        .get("items")
        .and_then(Value::as_array)
        .ok_or(NodeError::Network)?;
    let next = match reply.get("next") {
        None | Some(Value::Null) => None,
        other => Some(txid(other)?),
    };
    Ok(BtcPage {
        items: items.iter().map(tx).collect::<Result<_, _>>()?,
        next,
    })
}

impl<F: Fn(&str, Value) -> Result<Value, SidecarError>> BitcoinNode for SidecarNode<F> {
    fn tip(&self, api_url: &str) -> Result<u64, NodeError> {
        let reply = (self.0)("btc.tip", json!({ "apiUrl": api_url })).map_err(from_sidecar)?;
        reply
            .get("height")
            .and_then(Value::as_u64)
            .ok_or(NodeError::Network)
    }

    fn btc_balances(&self, api_url: &str, addresses: &[String]) -> Result<Vec<BtcSums>, NodeError> {
        let params = json!({ "apiUrl": api_url, "addresses": addresses });
        let reply = (self.0)("btc.balances", params).map_err(from_sidecar)?;
        let list = reply
            .get("balances")
            .and_then(Value::as_array)
            .filter(|list| list.len() == addresses.len())
            .ok_or(NodeError::Network)?;
        list.iter().map(sums).collect()
    }

    fn btc_history(
        &self,
        api_url: &str,
        address: &str,
        after: Option<&str>,
    ) -> Result<BtcPage, NodeError> {
        let params = json!({ "apiUrl": api_url, "address": address, "after": after });
        let reply = (self.0)("btc.history", params).map_err(from_sidecar)?;
        page(&reply)
    }
}
