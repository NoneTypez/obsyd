//! A spot order as the core reads it from the request it signs (E07, ADR 0064). The core never trusts what the
//! sidecar says an order is: it reads symbol, side, type, amount and price from exactly the bytes the signature
//! covers (the form body of Binance, the URL query of MEXC and BingX, the JSON body of the others), refuses any
//! field it does not know, a field twice and order fields outside the signed part. HTX signs only its query, not
//! the body of an order, so it has no orders in v1 (Q79).

use serde::de::{Deserializer as _, MapAccess, Visitor};
use serde_json::Value;

use super::schemes::{percent_decode, query, split_url};
use super::{ExchangeId, SignError, WireRequest};
use crate::db::decimal::{format_decimal, is_digits, parse_decimal_text};

/// An exact positive amount as plain decimal text (`1000`, `0.83`): digits and a scale, trailing zeros gone.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Decimal {
    raw: String,
    scale: u32,
}

impl Decimal {
    /// Digits with at most one point between digits; no sign, exponent or zero.
    pub fn parse(text: &str) -> Option<Self> {
        let (whole, fraction) = text.split_once('.').unwrap_or((text, "0"));
        if !is_digits(whole) || !is_digits(fraction) {
            return None;
        }
        let (raw, scale) = parse_decimal_text(text)?;
        Self::from_raw(&raw, scale)
    }

    /// From digits and a scale (as `db::decimal` gives them); none for zero.
    pub fn from_raw(raw: &str, scale: u32) -> Option<Self> {
        let (raw, scale) = crate::db::decimal::multiply(raw, scale, "1", 0)?;
        (raw != "0").then_some(Self { raw, scale })
    }

    pub fn raw(&self) -> (&str, u32) {
        (&self.raw, self.scale)
    }

    pub fn to_text(&self) -> String {
        format_decimal(&self.raw, self.scale).unwrap_or_default()
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Side {
    Buy,
    Sell,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OrderKind {
    Market,
    Limit,
}

/// How much the order trades: an amount of the base asset, or (a Gate market buy) of the quote asset to spend.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum OrderAmount {
    Base(Decimal),
    Quote(Decimal),
}

/// A spot order: the symbol in the exchange's own form (`ARBUSDT`, `ARB-USDT`, `ARB_USDT`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OrderSpec {
    pub symbol: String,
    pub side: Side,
    pub kind: OrderKind,
    pub amount: OrderAmount,
    /// The price of a limit order; none at market.
    pub price: Option<Decimal>,
}

/// Where the fields of an order are, and which are signed.
#[derive(Clone, Copy)]
enum Carrier {
    FormBody,
    UrlQuery,
    JsonBody,
}

/// The fields of an order on one exchange.
struct Form {
    path: &'static str,
    carrier: Carrier,
    symbol: &'static str,
    side: (&'static str, &'static str, &'static str),
    kind: (&'static str, &'static str, &'static str),
    amount: &'static str,
    price: &'static str,
    /// Fields that must be present with this value.
    fixed: &'static [(&'static str, &'static str)],
    /// A field that must name the base unit at market (Bybit, OKX); without it they buy in the quote unit.
    market_base: Option<(&'static str, &'static str)>,
    /// Gate spends the quote amount on a market buy.
    market_buy_in_quote: bool,
    /// Fields that do not change what the order trades (time, client id, time in force, the signature).
    free: &'static [&'static str],
}

const BINANCE_FREE: &[&str] = &[
    "timestamp",
    "recvWindow",
    "signature",
    "timeInForce",
    "newClientOrderId",
    "newOrderRespType",
];

const UPPER_SIDE: (&str, &str, &str) = ("side", "BUY", "SELL");
const LOWER_SIDE: (&str, &str, &str) = ("side", "buy", "sell");
const UPPER_TYPE: (&str, &str, &str) = ("type", "MARKET", "LIMIT");
const LOWER_TYPE: (&str, &str, &str) = ("type", "market", "limit");

/// Binance, MEXC and BingX share the names of their fields; only where they are signed differs.
const fn binance_like(path: &'static str, carrier: Carrier) -> Form {
    Form {
        path,
        carrier,
        symbol: "symbol",
        side: UPPER_SIDE,
        kind: UPPER_TYPE,
        amount: "quantity",
        price: "price",
        fixed: &[],
        market_base: None,
        market_buy_in_quote: false,
        free: BINANCE_FREE,
    }
}

const BYBIT: Form = Form {
    path: "/v5/order/create",
    carrier: Carrier::JsonBody,
    symbol: "symbol",
    side: ("side", "Buy", "Sell"),
    kind: ("orderType", "Market", "Limit"),
    amount: "qty",
    price: "price",
    fixed: &[("category", "spot")],
    market_base: Some(("marketUnit", "baseCoin")),
    market_buy_in_quote: false,
    free: &["orderLinkId", "timeInForce"],
};

const OKX: Form = Form {
    path: "/api/v5/trade/order",
    carrier: Carrier::JsonBody,
    symbol: "instId",
    side: LOWER_SIDE,
    kind: ("ordType", "market", "limit"),
    amount: "sz",
    price: "px",
    fixed: &[("tdMode", "cash")],
    market_base: Some(("tgtCcy", "base_ccy")),
    market_buy_in_quote: false,
    free: &["clOrdId"],
};

const KUCOIN: Form = Form {
    path: "/api/v1/orders",
    carrier: Carrier::JsonBody,
    symbol: "symbol",
    side: LOWER_SIDE,
    kind: LOWER_TYPE,
    amount: "size",
    price: "price",
    fixed: &[],
    market_base: None,
    market_buy_in_quote: false,
    free: &["clientOid", "timeInForce"],
};

const GATE: Form = Form {
    path: "/api/v4/spot/orders",
    carrier: Carrier::JsonBody,
    symbol: "currency_pair",
    side: LOWER_SIDE,
    kind: LOWER_TYPE,
    amount: "amount",
    price: "price",
    fixed: &[],
    market_base: None,
    market_buy_in_quote: true,
    free: &["text", "time_in_force", "account"],
};

fn form(exchange: ExchangeId) -> Option<Form> {
    Some(match exchange {
        ExchangeId::Binance => binance_like("/api/v3/order", Carrier::FormBody),
        ExchangeId::Mexc => binance_like("/api/v3/order", Carrier::UrlQuery),
        ExchangeId::Bingx => binance_like("/openApi/spot/v1/trade/order", Carrier::UrlQuery),
        ExchangeId::Bybit => BYBIT,
        ExchangeId::Okx => OKX,
        ExchangeId::Kucoin => KUCOIN,
        ExchangeId::Gate => GATE,
        ExchangeId::Htx => return None,
    })
}

/// Whether `method` and `path` place a spot order on `exchange`.
pub fn is_order(exchange: ExchangeId, method: &str, path: &str) -> bool {
    method == "POST" && form(exchange).is_some_and(|form| form.path == path)
}

/// The symbol of `base`/`quote` in the form of `exchange`; none for HTX and for names that are not
/// upper-case letters and digits.
pub fn exchange_symbol(exchange: ExchangeId, base: &str, quote: &str) -> Option<String> {
    let name = |text: &str| {
        (1..=20).contains(&text.len())
            && text
                .bytes()
                .all(|b| b.is_ascii_uppercase() || b.is_ascii_digit())
    };
    if !name(base) || !name(quote) {
        return None;
    }
    let joint = match exchange {
        ExchangeId::Binance | ExchangeId::Bybit | ExchangeId::Mexc => "",
        ExchangeId::Okx | ExchangeId::Kucoin | ExchangeId::Bingx => "-",
        ExchangeId::Gate => "_",
        ExchangeId::Htx => return None,
    };
    Some(format!("{base}{joint}{quote}"))
}

/// The order `request` places on `exchange`: `OperationNotAllowed` when it is not an order path,
/// `MalformedRequest` when its fields are not exactly an order the core understands.
pub fn parse_order(exchange: ExchangeId, request: &WireRequest) -> Result<OrderSpec, SignError> {
    let (_, _, path_and_query) = split_url(&request.url)?;
    let path = path_and_query.split('?').next().unwrap_or("");
    let form = form(exchange)
        .filter(|_| is_order(exchange, &request.method, path))
        .ok_or(SignError::OperationNotAllowed)?;
    let fields = signed_fields(form.carrier, request)?;
    read_order(&form, Fields(fields))
}

fn signed_fields(
    carrier: Carrier,
    request: &WireRequest,
) -> Result<Vec<(String, String)>, SignError> {
    let in_url = query(&request.url);
    let body = request.body.as_deref().unwrap_or("");
    match carrier {
        Carrier::UrlQuery if body.is_empty() => form_fields(in_url),
        Carrier::FormBody if in_url.is_empty() => form_fields(body),
        Carrier::JsonBody if in_url.is_empty() => json_fields(body),
        _ => Err(SignError::MalformedRequest),
    }
}

fn form_fields(text: &str) -> Result<Vec<(String, String)>, SignError> {
    text.split('&')
        .map(|pair| {
            let (name, value) = pair.split_once('=').ok_or(SignError::MalformedRequest)?;
            Ok((percent_decode(name)?, percent_decode(value)?))
        })
        .collect()
}

/// The fields of a flat JSON object of strings, in order and with repeats (`serde_json::Map` would drop them).
fn json_fields(text: &str) -> Result<Vec<(String, String)>, SignError> {
    struct Pairs;
    impl<'de> Visitor<'de> for Pairs {
        type Value = Vec<(String, Value)>;
        fn expecting(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
            f.write_str("an object")
        }
        fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> Result<Self::Value, A::Error> {
            let mut pairs = Vec::new();
            while let Some(pair) = map.next_entry::<String, Value>()? {
                pairs.push(pair);
            }
            Ok(pairs)
        }
    }
    let mut reader = serde_json::Deserializer::from_str(text);
    let pairs = (&mut reader)
        .deserialize_map(Pairs)
        .map_err(|_| SignError::MalformedRequest)?;
    reader.end().map_err(|_| SignError::MalformedRequest)?;
    pairs
        .into_iter()
        .map(|(name, value)| match value {
            Value::String(text) => Ok((name, text)),
            _ => Err(SignError::MalformedRequest),
        })
        .collect()
}

struct Fields(Vec<(String, String)>);

impl Fields {
    /// The value of `name`, required once.
    fn one(&self, name: &str) -> Result<&str, SignError> {
        self.optional(name)?.ok_or(SignError::MalformedRequest)
    }

    /// The value of `name` if present; twice is `MalformedRequest`.
    fn optional(&self, name: &str) -> Result<Option<&str>, SignError> {
        let mut found = self.0.iter().filter(|(field, _)| field == name);
        let first = found.next().map(|(_, value)| value.as_str());
        if found.next().is_some() {
            return Err(SignError::MalformedRequest);
        }
        Ok(first)
    }

    fn names(&self) -> impl Iterator<Item = &str> {
        self.0.iter().map(|(name, _)| name.as_str())
    }
}

fn choose<T>(value: &str, (first, second): (&str, &str), options: (T, T)) -> Result<T, SignError> {
    match value {
        v if v == first => Ok(options.0),
        v if v == second => Ok(options.1),
        _ => Err(SignError::MalformedRequest),
    }
}

/// Every field is one the form knows, and the fixed ones hold their values.
fn check_names(form: &Form, fields: &Fields) -> Result<(), SignError> {
    let known = |name: &str| {
        [
            form.symbol,
            form.side.0,
            form.kind.0,
            form.amount,
            form.price,
        ]
        .contains(&name)
            || form.fixed.iter().any(|(fixed, _)| *fixed == name)
            || form.market_base.is_some_and(|(field, _)| field == name)
            || form.free.contains(&name)
    };
    if !fields.names().all(known) {
        return Err(SignError::MalformedRequest);
    }
    for (name, value) in form.fixed {
        if fields.one(name)? != *value {
            return Err(SignError::MalformedRequest);
        }
    }
    Ok(())
}

/// A market order of Bybit and OKX names the base unit; a limit order may, with the same value.
fn check_unit(form: &Form, fields: &Fields, kind: OrderKind) -> Result<(), SignError> {
    if let Some((field, base)) = form.market_base {
        let unit = fields.optional(field)?;
        if unit.is_some_and(|unit| unit != base) || (kind == OrderKind::Market && unit.is_none()) {
            return Err(SignError::MalformedRequest);
        }
    }
    Ok(())
}

fn read_order(form: &Form, fields: Fields) -> Result<OrderSpec, SignError> {
    check_names(form, &fields)?;
    let side = choose(
        fields.one(form.side.0)?,
        (form.side.1, form.side.2),
        (Side::Buy, Side::Sell),
    )?;
    let kind_names = (form.kind.1, form.kind.2);
    let kind = choose(
        fields.one(form.kind.0)?,
        kind_names,
        (OrderKind::Market, OrderKind::Limit),
    )?;
    let amount = Decimal::parse(fields.one(form.amount)?).ok_or(SignError::MalformedRequest)?;
    let price = fields
        .optional(form.price)?
        .map(|text| Decimal::parse(text).ok_or(SignError::MalformedRequest))
        .transpose()?;
    if price.is_some() != (kind == OrderKind::Limit) {
        return Err(SignError::MalformedRequest);
    }
    check_unit(form, &fields, kind)?;
    let in_quote = form.market_buy_in_quote && kind == OrderKind::Market && side == Side::Buy;
    Ok(OrderSpec {
        symbol: fields.one(form.symbol)?.to_owned(),
        side,
        kind,
        amount: if in_quote {
            OrderAmount::Quote(amount)
        } else {
            OrderAmount::Base(amount)
        },
        price,
    })
}
