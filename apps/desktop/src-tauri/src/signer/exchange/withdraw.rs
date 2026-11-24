//! A withdrawal to a wallet as the core reads it from the request it signs (E06, ADR 0065). As with an order
//! (`order.rs`), the core never trusts what the sidecar says a withdrawal is: coin, network, address, amount and
//! the id of the request come from exactly the bytes the signature covers. A withdrawal is always on chain, from
//! the account the balances are read from, without a memo: a field the form does not know (a tag, an inner
//! transfer, a fee switch), a field twice, a field outside the signed part and a fixed field with another value
//! are refused. HTX signs only its query, not the body of a withdrawal, so it has none in v1.

use super::fields::{Carrier, Fields, Numbers, signed_fields};
use super::order::Decimal;
use super::schemes::split_url;
use super::{ExchangeId, SignError, WireRequest};

/// A withdrawal: where the coin goes and how much of it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WithdrawSpec {
    pub coin: String,
    /// The network as the request names it: the exchange's own name (`ARBI`, `ETH-Arbitrum One`). Whoever
    /// permits the withdrawal checks it against the names the core knows (`networks::names_network`).
    pub chain: String,
    pub address: String,
    pub amount: Decimal,
    /// The id of the request, on which the exchange refuses a repeat; none where it takes none (KuCoin).
    pub client_id: Option<String>,
}

/// The fields of a withdrawal on one exchange.
struct Form {
    path: &'static str,
    carrier: Carrier,
    coin: &'static str,
    chain: &'static str,
    address: &'static str,
    amount: &'static str,
    client_id: Option<&'static str>,
    /// Fields that must be present with this value: on chain, from the account the balances are read from.
    fixed: &'static [(&'static str, &'static str)],
    /// Fields that do not change what the withdrawal pays out (time, the signature).
    free: &'static [&'static str],
    /// Fields that are whole numbers in JSON (Bybit); every other field is text.
    whole: &'static [&'static str],
}

const SIGNED_QUERY: &[&str] = &["timestamp", "recvWindow", "signature"];

const fn binance_like(
    path: &'static str,
    carrier: Carrier,
    chain: &'static str,
    fixed: &'static [(&'static str, &'static str)],
) -> Form {
    Form {
        path,
        carrier,
        coin: "coin",
        chain,
        address: "address",
        amount: "amount",
        client_id: Some("withdrawOrderId"),
        fixed,
        free: SIGNED_QUERY,
        whole: &[],
    }
}

const BYBIT: Form = Form {
    path: "/v5/asset/withdraw/create",
    carrier: Carrier::JsonBody,
    coin: "coin",
    chain: "chain",
    address: "address",
    amount: "amount",
    client_id: Some("requestId"),
    fixed: &[("accountType", "UTA"), ("forceChain", "1")],
    free: &["timestamp"],
    whole: &["timestamp", "forceChain"],
};

const OKX: Form = Form {
    path: "/api/v5/asset/withdrawal",
    carrier: Carrier::JsonBody,
    coin: "ccy",
    chain: "chain",
    address: "toAddr",
    amount: "amt",
    client_id: Some("clientId"),
    fixed: &[("dest", "4")],
    free: &[],
    whole: &[],
};

const KUCOIN: Form = Form {
    path: "/api/v3/withdrawals",
    carrier: Carrier::JsonBody,
    coin: "currency",
    chain: "chain",
    address: "toAddress",
    amount: "amount",
    client_id: None,
    fixed: &[("withdrawType", "ADDRESS")],
    free: &[],
    whole: &[],
};

const GATE: Form = Form {
    path: "/api/v4/withdrawals",
    carrier: Carrier::JsonBody,
    coin: "currency",
    chain: "chain",
    address: "address",
    amount: "amount",
    client_id: Some("withdraw_order_id"),
    fixed: &[],
    free: &[],
    whole: &[],
};

fn form(exchange: ExchangeId) -> Option<Form> {
    Some(match exchange {
        ExchangeId::Binance => binance_like(
            "/sapi/v1/capital/withdraw/apply",
            Carrier::FormBody,
            "network",
            &[("walletType", "0")],
        ),
        ExchangeId::Mexc => binance_like(
            "/api/v3/capital/withdraw",
            Carrier::UrlQuery,
            "netWork",
            &[],
        ),
        ExchangeId::Bingx => binance_like(
            "/openApi/wallets/v1/capital/withdraw/apply",
            Carrier::UrlQuery,
            "network",
            &[("walletType", "1")],
        ),
        ExchangeId::Bybit => BYBIT,
        ExchangeId::Okx => OKX,
        ExchangeId::Kucoin => KUCOIN,
        ExchangeId::Gate => GATE,
        ExchangeId::Htx => return None,
    })
}

/// Whether `method` and `path` ask `exchange` for a withdrawal.
pub fn is_withdrawal(exchange: ExchangeId, method: &str, path: &str) -> bool {
    method == "POST" && form(exchange).is_some_and(|form| form.path == path)
}

/// Whether the core has withdrawals on `exchange` at all (not HTX).
pub fn has_withdrawals(exchange: ExchangeId) -> bool {
    form(exchange).is_some()
}

/// Whether a withdrawal of `exchange` carries an id of the request.
pub fn takes_client_id(exchange: ExchangeId) -> bool {
    form(exchange).is_some_and(|form| form.client_id.is_some())
}

/// The withdrawal `request` asks `exchange` for: `OperationNotAllowed` when it is not a withdrawal path,
/// `MalformedRequest` when its fields are not exactly a withdrawal the core understands.
pub fn parse_withdrawal(
    exchange: ExchangeId,
    request: &WireRequest,
) -> Result<WithdrawSpec, SignError> {
    let (_, _, path_and_query) = split_url(&request.url)?;
    let path = path_and_query.split('?').next().unwrap_or("");
    let form = form(exchange)
        .filter(|_| is_withdrawal(exchange, &request.method, path))
        .ok_or(SignError::OperationNotAllowed)?;
    let numbers = if form.whole.is_empty() {
        Numbers::Refused
    } else {
        Numbers::Whole
    };
    let fields = signed_fields(form.carrier, request, numbers)?;
    read_withdrawal(&form, &fields)
}

/// Every field is one the form knows, the fixed ones hold their values, and only the form's whole-number
/// fields were numbers.
fn check_names(form: &Form, fields: &Fields) -> Result<(), SignError> {
    let known = |name: &str| {
        [form.coin, form.chain, form.address, form.amount].contains(&name)
            || form.client_id == Some(name)
            || form.fixed.iter().any(|(fixed, _)| *fixed == name)
            || form.free.contains(&name)
    };
    if !fields.names().all(known) {
        return Err(SignError::MalformedRequest);
    }
    if fields.numbers().any(|name| !form.whole.contains(&name)) {
        return Err(SignError::MalformedRequest);
    }
    for (name, value) in form.fixed {
        if fields.one(name)? != *value {
            return Err(SignError::MalformedRequest);
        }
    }
    Ok(())
}

/// Letters and digits; `extra` names the other signs a value may hold.
pub(super) fn plain(text: &str, max: usize, extra: &[u8]) -> bool {
    (1..=max).contains(&text.len())
        && text
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || extra.contains(&b))
}

fn read_withdrawal(form: &Form, fields: &Fields) -> Result<WithdrawSpec, SignError> {
    check_names(form, fields)?;
    let coin = fields.one(form.coin)?;
    let chain = fields.one(form.chain)?;
    let address = fields.one(form.address)?;
    let amount = Decimal::parse(fields.one(form.amount)?).ok_or(SignError::MalformedRequest)?;
    let client_id = form.client_id.map(|name| fields.one(name)).transpose()?;
    // An address is letters and digits (base64url of TON adds `-` and `_`): a `:` would start a tag at OKX.
    let sound = plain(coin, 20, b"")
        && plain(chain, 40, b"- ")
        && plain(address, 120, b"-_")
        && client_id.is_none_or(|id| plain(id, 32, b""));
    if !sound {
        return Err(SignError::MalformedRequest);
    }
    Ok(WithdrawSpec {
        coin: coin.to_owned(),
        chain: chain.to_owned(),
        address: address.to_owned(),
        amount,
        client_id: client_id.map(str::to_owned),
    })
}
