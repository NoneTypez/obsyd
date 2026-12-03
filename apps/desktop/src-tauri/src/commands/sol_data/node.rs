//! Solana data as the core asks the sidecar (N04, ADR 0055). Every answer is checked here: amounts are digits that
//! fit a u64 (a change may carry a minus), lists have the asked lengths, addresses and mints are base58 of 32 bytes,
//! signatures of 64. Anything else counts as a network failure.

use serde_json::{Value, json};

use crate::commands::evm_chains::node::from_sidecar;
use crate::commands::{NodeError, SidecarNode};
use crate::sidecar::SidecarError;
use crate::signer::solana::SolanaAddress;
use crate::vault::base58;

/// Lamports and token units per wallet, in the order of the question; `tokens[i][j]` is mint `j` of wallet `i`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SolBalances {
    pub native: Vec<u64>,
    pub tokens: Vec<Vec<u64>>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SolTokenChange {
    pub mint: String,
    pub decimals: u32,
    /// Units the wallet gained (or lost, below zero).
    pub change: i128,
}

/// What one transaction did to the wallet, summed for it by the sidecar.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SolTx {
    pub signature: String,
    /// The block time in seconds.
    pub time: u64,
    pub failed: bool,
    /// The fee in lamports when the wallet paid it.
    pub fee: Option<u64>,
    /// The wallet's change in lamports, the fee included.
    pub sol: i128,
    pub tokens: Vec<SolTokenChange>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SolPage {
    pub items: Vec<SolTx>,
    /// The last signature of a full page: the next page comes before it.
    pub next: Option<String>,
}

pub trait SolanaNode {
    /// The genesis hash of the node's cluster: it answers, and says which network it is.
    fn genesis(&self, rpc_url: &str) -> Result<String, NodeError>;
    fn sol_balances(
        &self,
        rpc_url: &str,
        addresses: &[String],
        mints: &[String],
    ) -> Result<SolBalances, NodeError>;
    /// The token accounts of the wallet holding a listed mint: the feeds where incoming tokens show.
    fn sol_token_accounts(
        &self,
        rpc_url: &str,
        owner: &str,
        mints: &[String],
    ) -> Result<Vec<String>, NodeError>;
    /// One page of the transactions of `address` (the wallet or its token account), summed for `owner`.
    fn sol_history(
        &self,
        rpc_url: &str,
        address: &str,
        owner: &str,
        before: Option<&str>,
    ) -> Result<SolPage, NodeError>;
}

/// u64::MAX has 20 digits.
const MAX_DIGITS: usize = 20;

fn amount(text: &str) -> Option<i128> {
    let digits = text.strip_prefix('-').unwrap_or(text);
    let fits = !digits.is_empty()
        && digits.len() <= MAX_DIGITS
        && digits.bytes().all(|b| b.is_ascii_digit());
    let value: i128 = fits.then(|| digits.parse().ok()).flatten()?;
    let value = if text.starts_with('-') { -value } else { value };
    (value.unsigned_abs() <= u128::from(u64::MAX)).then_some(value)
}

fn units(value: Option<&Value>) -> Result<u64, NodeError> {
    let text = value.and_then(Value::as_str).ok_or(NodeError::Network)?;
    let value = amount(text).ok_or(NodeError::Network)?;
    u64::try_from(value).map_err(|_| NodeError::Network)
}

fn change(value: Option<&Value>) -> Result<i128, NodeError> {
    let text = value.and_then(Value::as_str).ok_or(NodeError::Network)?;
    amount(text).ok_or(NodeError::Network)
}

fn address(value: Option<&Value>) -> Result<String, NodeError> {
    let text = value.and_then(Value::as_str).ok_or(NodeError::Network)?;
    SolanaAddress::parse(text)
        .map(|_| text.to_owned())
        .map_err(|_| NodeError::Network)
}

fn signature(value: Option<&Value>) -> Result<String, NodeError> {
    let text = value.and_then(Value::as_str).ok_or(NodeError::Network)?;
    let bytes = (text.len() <= 88).then(|| base58::decode(text)).flatten();
    match bytes {
        Some(bytes) if bytes.len() == 64 => Ok(text.to_owned()),
        _ => Err(NodeError::Network),
    }
}

fn array(value: Option<&Value>, length: usize) -> Result<&Vec<Value>, NodeError> {
    value
        .and_then(Value::as_array)
        .filter(|list| list.len() == length)
        .ok_or(NodeError::Network)
}

fn token_change(value: &Value) -> Result<SolTokenChange, NodeError> {
    let decimals = value.get("decimals").and_then(Value::as_u64);
    Ok(SolTokenChange {
        mint: address(value.get("mint"))?,
        decimals: decimals.filter(|d| *d <= 255).ok_or(NodeError::Network)? as u32,
        change: change(value.get("change"))?,
    })
}

fn tx(value: &Value) -> Result<SolTx, NodeError> {
    let tokens = value.get("tokens").and_then(Value::as_array);
    let fee = match value.get("fee") {
        Some(Value::Null) => None,
        other => Some(units(other)?),
    };
    Ok(SolTx {
        signature: signature(value.get("signature"))?,
        time: value
            .get("time")
            .and_then(Value::as_u64)
            .ok_or(NodeError::Network)?,
        failed: value
            .get("failed")
            .and_then(Value::as_bool)
            .ok_or(NodeError::Network)?,
        fee,
        sol: change(value.get("sol"))?,
        tokens: tokens
            .ok_or(NodeError::Network)?
            .iter()
            .map(token_change)
            .collect::<Result<_, _>>()?,
    })
}

fn page(reply: &Value) -> Result<SolPage, NodeError> {
    let items = reply
        .get("items")
        .and_then(Value::as_array)
        .ok_or(NodeError::Network)?;
    let next = match reply.get("next") {
        None | Some(Value::Null) => None,
        other => Some(signature(other)?),
    };
    Ok(SolPage {
        items: items.iter().map(tx).collect::<Result<_, _>>()?,
        next,
    })
}

pub(crate) fn balances(
    reply: &Value,
    wallets: usize,
    mints: usize,
) -> Result<SolBalances, NodeError> {
    let native = array(reply.get("native"), wallets)?;
    let tokens = array(reply.get("tokens"), wallets)?;
    Ok(SolBalances {
        native: native
            .iter()
            .map(|v| units(Some(v)))
            .collect::<Result<_, _>>()?,
        tokens: tokens
            .iter()
            .map(|held| {
                let held = array(Some(held), mints)?;
                held.iter().map(|v| units(Some(v))).collect()
            })
            .collect::<Result<_, _>>()?,
    })
}

impl<F: Fn(&str, Value) -> Result<Value, SidecarError>> SolanaNode for SidecarNode<F> {
    fn genesis(&self, rpc_url: &str) -> Result<String, NodeError> {
        let reply = (self.0)("sol.genesis", json!({ "rpcUrl": rpc_url })).map_err(from_sidecar)?;
        address(reply.get("hash"))
    }

    fn sol_balances(
        &self,
        rpc_url: &str,
        addresses: &[String],
        mints: &[String],
    ) -> Result<SolBalances, NodeError> {
        let params = json!({ "rpcUrl": rpc_url, "addresses": addresses, "mints": mints });
        let reply = (self.0)("sol.balances", params).map_err(from_sidecar)?;
        balances(&reply, addresses.len(), mints.len())
    }

    fn sol_token_accounts(
        &self,
        rpc_url: &str,
        owner: &str,
        mints: &[String],
    ) -> Result<Vec<String>, NodeError> {
        let params = json!({ "rpcUrl": rpc_url, "owner": owner, "mints": mints });
        let reply = (self.0)("sol.tokenAccounts", params).map_err(from_sidecar)?;
        let accounts = reply.get("accounts").and_then(Value::as_array);
        accounts
            .ok_or(NodeError::Network)?
            .iter()
            .map(|a| address(Some(a)))
            .collect()
    }

    fn sol_history(
        &self,
        rpc_url: &str,
        address: &str,
        owner: &str,
        before: Option<&str>,
    ) -> Result<SolPage, NodeError> {
        let params =
            json!({ "rpcUrl": rpc_url, "address": address, "owner": owner, "before": before });
        let reply = (self.0)("sol.history", params).map_err(from_sidecar)?;
        page(&reply)
    }
}
