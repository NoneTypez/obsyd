//! Balances and history as the core asks the sidecar (N02, ADR 0038). Every answer is checked here: amounts are
//! digits, lists have the asked lengths, a cursor is a flat object. Anything else counts as a network failure.

use serde::Deserialize;
use serde_json::{Map, Value, json};

use crate::commands::evm_chains::node::from_sidecar;
use crate::commands::{EvmNode, NodeError, SidecarNode};
use crate::sidecar::SidecarError;

/// An opaque cursor of the explorer: a flat object, sent back as it came.
pub type Cursor = Map<String, Value>;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BalancesReply {
    /// Per wallet: wei as digits, `None` when that one call failed.
    pub native: Vec<Option<String>>,
    /// Per wallet, per token: the smallest unit as digits, `None` when that one call failed.
    pub tokens: Vec<Vec<Option<String>>>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HistoryKind {
    Transactions,
    TokenTransfers,
}

/// A transaction of the wallet as the explorer lists it.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct RawTransaction {
    pub hash: String,
    pub from: String,
    pub to: Option<String>,
    pub value: String,
    pub fee: Option<String>,
    pub status: Option<String>,
    pub timestamp: Option<String>,
}

/// An ERC-20 transfer to or from the wallet.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct RawTransfer {
    pub hash: String,
    pub from: String,
    pub to: String,
    pub value: String,
    pub decimals: Option<String>,
    pub token: String,
    pub timestamp: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum HistoryItems {
    Transactions(Vec<RawTransaction>),
    TokenTransfers(Vec<RawTransfer>),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HistoryPage {
    pub items: HistoryItems,
    pub next: Option<Cursor>,
}

pub trait EvmDataNode: EvmNode {
    fn balances(
        &self,
        rpc_url: &str,
        addresses: &[String],
        tokens: &[String],
    ) -> Result<BalancesReply, NodeError>;

    fn history(
        &self,
        api_url: &str,
        address: &str,
        kind: HistoryKind,
        cursor: Option<&Cursor>,
    ) -> Result<HistoryPage, NodeError>;
}

/// The most keys a cursor of the explorer may have.
const MAX_CURSOR_KEYS: usize = 16;

fn is_digits(text: &str) -> bool {
    !text.is_empty() && text.len() <= 78 && text.bytes().all(|b| b.is_ascii_digit())
}

/// A list of `len` amounts, each digits or `null`.
fn amounts(value: Option<&Value>, len: usize) -> Result<Vec<Option<String>>, NodeError> {
    let list = value.and_then(Value::as_array).ok_or(NodeError::Network)?;
    if list.len() != len {
        return Err(NodeError::Network);
    }
    list.iter()
        .map(|item| match item {
            Value::Null => Ok(None),
            Value::String(text) if is_digits(text) => Ok(Some(text.clone())),
            _ => Err(NodeError::Network),
        })
        .collect()
}

fn balances_reply(
    reply: &Value,
    wallets: usize,
    tokens: usize,
) -> Result<BalancesReply, NodeError> {
    let native = amounts(reply.get("native"), wallets)?;
    let rows = reply
        .get("tokens")
        .and_then(Value::as_array)
        .filter(|rows| rows.len() == wallets)
        .ok_or(NodeError::Network)?;
    let tokens = rows
        .iter()
        .map(|row| amounts(Some(row), tokens))
        .collect::<Result<_, _>>()?;
    Ok(BalancesReply { native, tokens })
}

fn cursor(value: Option<&Value>) -> Result<Option<Cursor>, NodeError> {
    match value {
        None | Some(Value::Null) => Ok(None),
        Some(Value::Object(map))
            if map.len() <= MAX_CURSOR_KEYS
                && map.values().all(|v| !v.is_object() && !v.is_array()) =>
        {
            Ok(Some(map.clone()))
        }
        Some(_) => Err(NodeError::Network),
    }
}

fn history_page(reply: Value, kind: HistoryKind) -> Result<HistoryPage, NodeError> {
    let next = cursor(reply.get("next"))?;
    let items = reply.get("items").cloned().ok_or(NodeError::Network)?;
    let items = match kind {
        HistoryKind::Transactions => serde_json::from_value(items).map(HistoryItems::Transactions),
        HistoryKind::TokenTransfers => {
            serde_json::from_value(items).map(HistoryItems::TokenTransfers)
        }
    }
    .map_err(|_| NodeError::Network)?;
    Ok(HistoryPage { items, next })
}

impl HistoryKind {
    fn as_str(self) -> &'static str {
        match self {
            Self::Transactions => "transactions",
            Self::TokenTransfers => "tokenTransfers",
        }
    }
}

impl<F: Fn(&str, Value) -> Result<Value, SidecarError>> EvmDataNode for SidecarNode<F> {
    fn balances(
        &self,
        rpc_url: &str,
        addresses: &[String],
        tokens: &[String],
    ) -> Result<BalancesReply, NodeError> {
        let params = json!({ "rpcUrl": rpc_url, "addresses": addresses, "tokens": tokens });
        let reply = (self.0)("evm.balances", params).map_err(from_sidecar)?;
        balances_reply(&reply, addresses.len(), tokens.len())
    }

    fn history(
        &self,
        api_url: &str,
        address: &str,
        kind: HistoryKind,
        cursor: Option<&Cursor>,
    ) -> Result<HistoryPage, NodeError> {
        let params = json!({ "apiUrl": api_url, "address": address, "kind": kind.as_str(), "cursor": cursor });
        let reply = (self.0)("evm.history", params).map_err(from_sidecar)?;
        history_page(reply, kind)
    }
}
