//! One spot order (EX-10). The quote reads the pair's rules and last price from the exchange and the account's
//! stored balance; placing it allows a run of exactly this order (`RunBook::approve_orders`), has the sidecar
//! place it (the core signs it inside the run) and ends the run with the exchange's answer.

use super::assets::{Events, exchange_of, from_db, open};
use super::math::{Amount, cmp, fee_of, is_zero, parse, round_down, text, times, zero};
use super::node::{MarketRules, SpotNode, SpotOrderCall};
use super::{OrderQuote, OrderRequest, OrderSide, OrderType, PlacedOrder, QUOTE, SpotError};
use crate::commands::VaultHandle;
use crate::commands::wallets::{TokenAmount, UsdAmount};
use crate::db::{ActivityLog, Database, ExchangeBalances, Exchanges, new_id};
use crate::limits::Usd;
use crate::runs::{Key, Level, Line, OrderEnd, PermittedOrder, RunBook, Var, Word};
use crate::signer::exchange::{
    Decimal, ExchangeId, OrderAmount, OrderKind, OrderSpec, Side, exchange_symbol,
};

/// An order checked against the pair's rules and the account's balance.
pub(super) struct Prepared {
    pub exchange: ExchangeId,
    pub symbol: String,
    pub quantity: Amount,
    pub price: Option<Amount>,
    pub total: Amount,
    pub fee: Amount,
    pub available: Amount,
    pub available_asset: String,
    pub enough: bool,
    pub below_min: bool,
    pub rules: MarketRules,
}

fn exchange_of_account(database: &Database, account: &str) -> Result<ExchangeId, SpotError> {
    let (exchange, _) = Exchanges::new(database.clone())
        .signing_account(account)
        .map_err(from_db)?
        .ok_or(SpotError::UnknownAccount)?;
    exchange_of(&exchange)
}

/// What the trading account has free of `asset` in its last read: an order cannot use the funding account (E10).
pub(super) fn free_of(
    database: &Database,
    account: &str,
    asset: &str,
) -> Result<Amount, SpotError> {
    let holdings = ExchangeBalances::new(database.clone())
        .trading_of(account)
        .map_err(from_db)?;
    Ok(holdings
        .holdings
        .into_iter()
        .find(|holding| holding.asset == asset)
        .map_or_else(zero, |holding| holding.free))
}

/// Under the least quantity or value of the pair (a zero quantity is under it too).
pub(super) fn below_min(rules: &MarketRules, quantity: &Amount, value: &Amount) -> bool {
    is_zero(quantity)
        || cmp(quantity, &rules.min_qty).is_lt()
        || cmp(value, &rules.min_notional).is_lt()
}

pub(super) fn prepare(
    database: &Database,
    node: &dyn SpotNode,
    request: &OrderRequest,
) -> Result<Prepared, SpotError> {
    let exchange = exchange_of_account(database, &request.account_id)?;
    let symbol = exchange_symbol(exchange, &request.base, QUOTE).ok_or(SpotError::Unsupported)?;
    let amount = parse(&request.amount).ok_or(SpotError::BadAmount)?;
    let limit = match (request.kind, request.price.as_deref()) {
        (OrderType::Market, _) => None,
        (OrderType::Limit, Some(price)) => Some(parse(price).ok_or(SpotError::BadAmount)?),
        (OrderType::Limit, None) => return Err(SpotError::BadAmount),
    };
    let rules = node.market(exchange, &symbol)?;
    let quantity = round_down(&amount, &rules.qty_step);
    let price = limit.map(|price| round_down(&price, &rules.price_step));
    if price.as_ref().is_some_and(is_zero) {
        return Err(SpotError::BadAmount);
    }
    let total = times(&quantity, price.as_ref().unwrap_or(&rules.last));
    let (given, needed) = match request.side {
        OrderSide::Sell => (request.base.clone(), quantity.clone()),
        OrderSide::Buy => (QUOTE.to_owned(), total.clone()),
    };
    let available = free_of(database, &request.account_id, &given)?;
    Ok(Prepared {
        exchange,
        symbol,
        enough: !cmp(&needed, &available).is_gt(),
        below_min: below_min(&rules, &quantity, &total),
        fee: fee_of(&total),
        quantity,
        price,
        total,
        available,
        available_asset: given,
        rules,
    })
}

fn usd((raw, decimals): Amount) -> UsdAmount {
    UsdAmount { raw, decimals }
}

pub fn quote_with(
    vault: &VaultHandle,
    node: &dyn SpotNode,
    request: &OrderRequest,
) -> (Result<OrderQuote, SpotError>, Events) {
    let mut events = Vec::new();
    let result = open(vault, &mut events).and_then(|database| {
        let p = prepare(&database, node, request)?;
        let (raw, decimals) = p.available;
        Ok(OrderQuote {
            total: usd(p.total),
            fee: usd(p.fee),
            available: TokenAmount { raw, decimals },
            available_asset: p.available_asset,
            enough: p.enough,
            below_min: p.below_min,
        })
    });
    (result, events)
}

/// The order the core permits and the sidecar writes: a Gate market buy spends the quote amount.
pub(super) fn spec_of(
    p: &Prepared,
    side: OrderSide,
    kind: OrderType,
) -> Result<OrderSpec, SpotError> {
    let decimal = |value: &Amount| Decimal::parse(&text(value)).ok_or(SpotError::BelowMin);
    let in_quote =
        p.exchange == ExchangeId::Gate && side == OrderSide::Buy && kind == OrderType::Market;
    let amount = if in_quote {
        OrderAmount::Quote(decimal(&round_down(&p.total, &p.rules.price_step))?)
    } else {
        OrderAmount::Base(decimal(&p.quantity)?)
    };
    Ok(OrderSpec {
        symbol: p.symbol.clone(),
        side: if side == OrderSide::Buy {
            Side::Buy
        } else {
            Side::Sell
        },
        kind: if kind == OrderType::Limit {
            OrderKind::Limit
        } else {
            OrderKind::Market
        },
        amount,
        price: p.price.as_ref().map(decimal).transpose()?,
    })
}

/// Our id of an order: letters and digits, as every exchange takes it.
pub(super) fn client_id() -> String {
    let id: String = new_id()
        .chars()
        .filter(char::is_ascii_alphanumeric)
        .take(23)
        .collect();
    format!("o{id}")
}

pub(super) fn call_of(
    exchange: ExchangeId,
    account: &str,
    run: &str,
    spec: &OrderSpec,
) -> SpotOrderCall {
    let amount = match &spec.amount {
        OrderAmount::Base(value) | OrderAmount::Quote(value) => value.to_text(),
    };
    SpotOrderCall {
        exchange,
        account: account.to_owned(),
        run: run.to_owned(),
        symbol: spec.symbol.clone(),
        side: if spec.side == Side::Buy {
            "buy"
        } else {
            "sell"
        },
        kind: if spec.kind == OrderKind::Limit {
            "limit"
        } else {
            "market"
        },
        amount,
        price: spec.price.as_ref().map(Decimal::to_text),
        client_id: client_id(),
    }
}

pub(super) fn usd_fee(fee: &Amount) -> Usd {
    Usd::from_raw(&fee.0, fee.1).unwrap_or_else(|| Usd::parse("0").expect("zero"))
}

pub fn place_with(
    vault: &VaultHandle,
    book: &RunBook,
    node: &dyn SpotNode,
    request: &OrderRequest,
    now: &dyn Fn() -> u64,
) -> (Result<PlacedOrder, SpotError>, Events) {
    let mut events = Vec::new();
    let result = open(vault, &mut events).and_then(|database| {
        let p = prepare(&database, node, request)?;
        if p.below_min {
            return Err(SpotError::BelowMin);
        }
        if !p.enough {
            return Err(SpotError::NotEnough);
        }
        let spec = spec_of(&p, request.side, request.kind)?;
        let permitted = PermittedOrder {
            account: request.account_id.clone(),
            exchange: p.exchange,
            order: spec.clone(),
            fee_usd: usd_fee(&p.fee),
        };
        let run = book
            .approve_orders(&database, vec![permitted], now())
            .map_err(|_| SpotError::Storage)?;
        let outcome = node.order(&call_of(p.exchange, &request.account_id, &run, &spec));
        let line = order_line(&p.symbol, &spec, &outcome);
        book.order_result(&database, &run, &line, now());
        let end = if outcome.is_ok() {
            OrderEnd::Done
        } else {
            OrderEnd::Failed
        };
        book.finish_orders(&database, &run, end, now());
        let audit = format!("exchange={}; {}", p.exchange.as_str(), line.message());
        let action = if outcome.is_ok() {
            "order"
        } else {
            "order_failed"
        };
        ActivityLog::new(database)
            .append("exchanges", action, &audit)
            .map_err(from_db)?;
        outcome.map(|filled| PlacedOrder { filled })
    });
    (result, events)
}

/// The run's line about one order: the pair, side, type and what came of it; no amount or account.
pub(super) fn order_line(
    symbol: &str,
    spec: &OrderSpec,
    outcome: &Result<bool, SpotError>,
) -> Line {
    let side = if spec.side == Side::Buy {
        "buy"
    } else {
        "sell"
    };
    let kind = if spec.kind == OrderKind::Limit {
        "limit"
    } else {
        "market"
    };
    let word = |text: &'static str| Var::word(&Word::of(text));
    let line = Line::new(Level::Info, &Word::of("order"), Key::Order)
        .with("symbol", Var::asset(symbol))
        .with("side", word(side))
        .with("type", word(kind));
    match outcome {
        Ok(true) => line.with("status", word("filled")),
        Ok(false) => line.with("status", word("placed")),
        Err(error) => line
            .with("status", word("failed"))
            .with("reason", word(error.word())),
    }
}
