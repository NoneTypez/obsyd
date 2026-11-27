//! What a batch asks of the networks and the exchanges (B01, ADR 0067), through the sidecar: whether a transfer would
//! go through (`evm.check`), sending it inside the run (`evm.send`), what became of it (`evm.receipt`), the terms of a
//! withdrawal (`exchange.withdrawTerms`), the withdrawal itself (`exchange.withdraw`) and a withdrawal in the history
//! (`exchange.withdrawal`). Only ids, public addresses, coins, network codes and decimal text go out.

use std::time::Duration;

use serde_json::{Value, json};

use super::super::ExchangeTransferError as Error;
use super::super::node::{SidecarWithdraw, WithdrawCall, WithdrawNode, from_sidecar};
use crate::commands::evm_chains::SidecarNode;
use crate::commands::spot::math::{Amount, parse};
use crate::commands::transfer::{
    Receipt, RunRef, SendError, TransferCall, TransferNode, read_receipt, receipt_params,
    transfer_params,
};
use crate::runs::GasPaid;
use crate::sidecar::SidecarError;
use crate::signer::exchange::ExchangeId;

/// The node's answer to a transfer it was asked about.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Checked {
    /// It would go through at this gas and highest fee per gas; the sender holds `balance` wei.
    Fits {
        gas: String,
        max_fee_per_gas: String,
        balance: String,
    },
    /// The node refuses it (a revert, too little to pay).
    Refused,
}

/// What became of a sent transaction or a requested withdrawal.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Outcome {
    Pending,
    Confirmed,
    Failed,
}

/// The terms of a withdrawal of one coin in one network: the fee and the minimum in the coin, the step of an amount.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Terms {
    pub fee: Amount,
    pub min: Amount,
    pub step: Option<Amount>,
    pub enabled: bool,
}

/// A withdrawal looked up in the history of the account that asked for it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Lookup {
    pub exchange: ExchangeId,
    pub account: String,
    pub coin: String,
    /// The exchange's id of it, when the request was answered.
    pub id: Option<String>,
    pub client_id: String,
    pub address: String,
    pub amount: String,
    pub since_ms: u64,
}

/// A transfer from the trading account to the funding account of an OKX or KuCoin account (E10): what the funding
/// account lacks for one withdrawal, under the core's id, inside the run of that withdrawal.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TopUpCall {
    pub exchange: ExchangeId,
    pub account: String,
    pub run: String,
    pub coin: String,
    pub amount: String,
    pub client_id: String,
}

pub trait BatchNode: Sync {
    fn check(&self, call: &TransferCall, chain_id: u64) -> Result<Checked, Error>;
    fn send(&self, call: &TransferCall, run: &RunRef) -> Result<String, SendError>;
    /// What became of a sent transfer, with the gas it paid once mined (W07b).
    fn receipt(&self, rpc_url: &str, hash: &str) -> Result<(Outcome, Option<GasPaid>), Error>;
    fn terms(
        &self,
        exchange: ExchangeId,
        account: &str,
        coin: &str,
        network: &str,
    ) -> Result<Option<Terms>, Error>;
    fn withdraw(&self, call: &WithdrawCall) -> Result<String, Error>;
    /// The exchange's id and the outcome of the withdrawal, or none when the history does not hold it.
    fn lookup(&self, lookup: &Lookup) -> Result<Option<(String, Outcome)>, Error>;
    /// What the funding account of an OKX or KuCoin account holds free of `coin` (E10).
    fn funding_free(
        &self,
        _exchange: ExchangeId,
        _account: &str,
        _coin: &str,
    ) -> Result<Amount, Error> {
        Err(Error::Unsupported)
    }
    /// Moves `call.amount` from the trading account to the funding account; the exchange's id of the transfer.
    fn top_up(&self, _call: &TopUpCall) -> Result<String, Error> {
        Err(Error::Unsupported)
    }
}

/// How long the core waits for one answer of the sidecar, by method.
pub fn timeout_of(method: &str) -> Duration {
    match method {
        "evm.send" => crate::commands::transfer::SEND_CALL_TIMEOUT,
        "exchange.withdraw" | "exchange.transfer" => super::super::WITHDRAW_CALL_TIMEOUT,
        _ => Duration::from_secs(45),
    }
}

/// The batch's node behind the sidecar; `base_url` points the exchange calls at a stub or a test network.
pub struct SidecarBatch<F> {
    ask: F,
    base_url: Option<String>,
}

impl<F> SidecarBatch<F> {
    pub fn new(ask: F, base_url: Option<String>) -> Self {
        Self { ask, base_url }
    }
}

fn digits(reply: &Value, field: &str) -> Result<String, Error> {
    match reply.get(field).and_then(Value::as_str) {
        Some(text) if !text.is_empty() && text.bytes().all(|b| b.is_ascii_digit()) => {
            Ok(text.to_owned())
        }
        _ => Err(Error::Unreachable),
    }
}

fn amount(reply: &Value, field: &str) -> Result<Amount, Error> {
    reply
        .get(field)
        .and_then(Value::as_str)
        .and_then(parse)
        .ok_or(Error::Unreachable)
}

fn outcome(text: Option<&str>) -> Result<Outcome, Error> {
    match text {
        Some("pending") => Ok(Outcome::Pending),
        Some("confirmed") => Ok(Outcome::Confirmed),
        Some("failed" | "reverted") => Ok(Outcome::Failed),
        _ => Err(Error::Unreachable),
    }
}

fn terms_of(reply: &Value) -> Result<Option<Terms>, Error> {
    let terms = reply.get("terms").ok_or(Error::Unreachable)?;
    if terms.is_null() {
        return Ok(None);
    }
    let step = match terms.get("step") {
        Some(Value::Null) | None => None,
        Some(_) => Some(amount(terms, "step")?),
    };
    Ok(Some(Terms {
        fee: amount(terms, "fee")?,
        min: amount(terms, "min")?,
        step,
        enabled: terms["enabled"].as_bool().ok_or(Error::Unreachable)?,
    }))
}

impl<F: Fn(&str, Value) -> Result<Value, SidecarError> + Sync> SidecarBatch<F> {
    fn ask(&self, method: &str, params: Value) -> Result<Value, Error> {
        (self.ask)(method, params).map_err(from_sidecar)
    }

    /// The parameters that name an exchange account, with the stub's origin when there is one.
    fn account(&self, exchange: ExchangeId, account: &str) -> Value {
        let mut params = json!({ "exchange": exchange.as_str(), "account": account });
        if let Some(base_url) = &self.base_url {
            params["baseUrl"] = json!(base_url);
        }
        params
    }
}

impl<F: Fn(&str, Value) -> Result<Value, SidecarError> + Sync> BatchNode for SidecarBatch<F> {
    fn check(&self, call: &TransferCall, chain_id: u64) -> Result<Checked, Error> {
        let mut params = transfer_params(call);
        params["chainId"] = json!(chain_id);
        let reply = self.ask("evm.check", params)?;
        if reply["refused"].as_bool() == Some(true) {
            return Ok(Checked::Refused);
        }
        Ok(Checked::Fits {
            gas: digits(&reply, "gas")?,
            max_fee_per_gas: digits(&reply, "maxFeePerGas")?,
            balance: digits(&reply, "balance")?,
        })
    }

    fn send(&self, call: &TransferCall, run: &RunRef) -> Result<String, SendError> {
        SidecarNode(&self.ask).send(call, run)
    }

    fn receipt(&self, rpc_url: &str, hash: &str) -> Result<(Outcome, Option<GasPaid>), Error> {
        let reply = self.ask("evm.receipt", receipt_params(rpc_url, hash, None))?;
        match read_receipt(&reply).ok_or(Error::Unreachable)? {
            Receipt::Pending { .. } => Ok((Outcome::Pending, None)),
            Receipt::Mined { went: true, paid } => Ok((Outcome::Confirmed, Some(paid))),
            Receipt::Mined { went: false, paid } => Ok((Outcome::Failed, Some(paid))),
        }
    }

    fn terms(
        &self,
        exchange: ExchangeId,
        account: &str,
        coin: &str,
        network: &str,
    ) -> Result<Option<Terms>, Error> {
        let mut params = self.account(exchange, account);
        params["coin"] = json!(coin);
        params["network"] = json!(network);
        terms_of(&self.ask("exchange.withdrawTerms", params)?)
    }

    fn withdraw(&self, call: &WithdrawCall) -> Result<String, Error> {
        match &self.base_url {
            Some(base_url) => SidecarWithdraw::at(&self.ask, base_url).withdraw(call),
            None => SidecarWithdraw::new(&self.ask).withdraw(call),
        }
    }

    fn funding_free(
        &self,
        exchange: ExchangeId,
        account: &str,
        coin: &str,
    ) -> Result<Amount, Error> {
        let reply = self.ask("exchange.fundingBalance", self.account(exchange, account))?;
        let rows = reply["balances"].as_array().ok_or(Error::Unreachable)?;
        let row = rows.iter().find(|row| row["asset"].as_str() == Some(coin));
        match row {
            Some(row) => amount(row, "free"),
            None => Ok(("0".to_owned(), 0)),
        }
    }

    fn top_up(&self, call: &TopUpCall) -> Result<String, Error> {
        let mut params = self.account(call.exchange, &call.account);
        params["run"] = json!(call.run);
        params["transfer"] = json!({
            "coin": call.coin,
            "amount": call.amount,
            "clientId": call.client_id,
        });
        let reply = self.ask("exchange.transfer", params)?;
        Ok(reply["id"].as_str().ok_or(Error::Rejected)?.to_owned())
    }

    fn lookup(&self, lookup: &Lookup) -> Result<Option<(String, Outcome)>, Error> {
        let mut params = self.account(lookup.exchange, &lookup.account);
        let mut wanted = json!({
            "coin": lookup.coin,
            "clientId": lookup.client_id,
            "address": lookup.address,
            "amount": lookup.amount,
            "since": lookup.since_ms,
        });
        if let Some(id) = &lookup.id {
            wanted["id"] = json!(id);
        }
        params["lookup"] = wanted;
        let reply = self.ask("exchange.withdrawal", params)?;
        if reply["found"].as_bool() != Some(true) {
            return Ok(None);
        }
        let id = reply["id"].as_str().ok_or(Error::Unreachable)?.to_owned();
        Ok(Some((id, outcome(reply["status"].as_str())?)))
    }
}
