//! A transfer between the accounts of one exchange account as the core reads it from the request it signs (E10,
//! ADR 0068). OKX and KuCoin pay a withdrawal only from the funding account while orders and the balances of E04
//! use the trading one, so before a withdrawal the core may move the coin from trading to funding. Only that
//! direction, only inside the same account (no sub-account, no margin or isolated account) and only with the id of
//! the request the core gave: a field the form does not know, a field twice or outside the signed JSON body, a fixed
//! field with another value and an amount that is not a plain positive decimal are refused. As with an order and
//! a withdrawal, coin, amount and id come from exactly the bytes the signature covers.

use super::fields::{Carrier, Numbers, signed_fields};
use super::order::Decimal;
use super::schemes::split_url;
use super::withdraw::plain;
use super::{ExchangeId, SignError, WireRequest};

/// A transfer from the trading account to the funding account of the same exchange account.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TransferSpec {
    pub coin: String,
    pub amount: Decimal,
    /// The id of the request, on which the exchange refuses a repeat.
    pub client_id: String,
}

/// The fields of a transfer on one exchange (a JSON body on both).
struct Form {
    path: &'static str,
    coin: &'static str,
    amount: &'static str,
    client_id: &'static str,
    /// From the trading account to the funding account of the same account.
    fixed: &'static [(&'static str, &'static str)],
}

const OKX: Form = Form {
    path: "/api/v5/asset/transfer",
    coin: "ccy",
    amount: "amt",
    client_id: "clientId",
    fixed: &[("type", "0"), ("from", "18"), ("to", "6")],
};

const KUCOIN: Form = Form {
    path: "/api/v3/accounts/universal-transfer",
    coin: "currency",
    amount: "amount",
    client_id: "clientOid",
    fixed: &[
        ("type", "INTERNAL"),
        ("fromAccountType", "TRADE"),
        ("toAccountType", "MAIN"),
    ],
};

fn form(exchange: ExchangeId) -> Option<Form> {
    match exchange {
        ExchangeId::Okx => Some(OKX),
        ExchangeId::Kucoin => Some(KUCOIN),
        _ => None,
    }
}

/// Whether `method` and `path` ask `exchange` for a transfer between its accounts.
pub fn is_transfer(exchange: ExchangeId, method: &str, path: &str) -> bool {
    method == "POST" && form(exchange).is_some_and(|form| form.path == path)
}

/// Whether a withdrawal of `exchange` pays from a funding account the core tops up first (OKX, KuCoin).
pub fn has_transfers(exchange: ExchangeId) -> bool {
    form(exchange).is_some()
}

/// The transfer `request` asks `exchange` for: `OperationNotAllowed` when it is not a transfer path,
/// `MalformedRequest` when its fields are not exactly a transfer the core understands.
pub fn parse_transfer(
    exchange: ExchangeId,
    request: &WireRequest,
) -> Result<TransferSpec, SignError> {
    let (_, _, path_and_query) = split_url(&request.url)?;
    let path = path_and_query.split('?').next().unwrap_or("");
    let form = form(exchange)
        .filter(|_| is_transfer(exchange, &request.method, path))
        .ok_or(SignError::OperationNotAllowed)?;
    let fields = signed_fields(Carrier::JsonBody, request, Numbers::Refused)?;
    let known = |name: &str| {
        [form.coin, form.amount, form.client_id].contains(&name)
            || form.fixed.iter().any(|(fixed, _)| *fixed == name)
    };
    if !fields.names().all(known) {
        return Err(SignError::MalformedRequest);
    }
    for (name, value) in form.fixed {
        if fields.one(name)? != *value {
            return Err(SignError::MalformedRequest);
        }
    }
    let coin = fields.one(form.coin)?;
    let client_id = fields.one(form.client_id)?;
    let amount = Decimal::parse(fields.one(form.amount)?).ok_or(SignError::MalformedRequest)?;
    if !(plain(coin, 20, b"") && plain(client_id, 32, b"")) {
        return Err(SignError::MalformedRequest);
    }
    Ok(TransferSpec {
        coin: coin.to_owned(),
        amount,
        client_id: client_id.to_owned(),
    })
}
