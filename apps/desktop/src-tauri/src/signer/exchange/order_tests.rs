use std::collections::BTreeMap;

use super::order::{
    Decimal, OrderAmount, OrderKind, OrderSpec, Side, exchange_symbol, parse_order,
};
use super::{ExchangeId, SignError, WireRequest};

const BASE: &str = "https://api.example.test";

fn post(path_and_query: &str, body: Option<&str>) -> WireRequest {
    WireRequest {
        method: "POST".to_owned(),
        url: format!("{BASE}{path_and_query}"),
        headers: BTreeMap::new(),
        body: body.map(str::to_owned),
    }
}

fn dec(text: &str) -> Decimal {
    Decimal::parse(text).expect("a plain decimal")
}

fn spec(
    symbol: &str,
    side: Side,
    kind: OrderKind,
    amount: OrderAmount,
    price: Option<&str>,
) -> OrderSpec {
    OrderSpec {
        symbol: symbol.to_owned(),
        side,
        kind,
        amount,
        price: price.map(dec),
    }
}

#[test]
fn binance_reads_the_signed_form_body() {
    let body = "timestamp=1700000000000&symbol=ARBUSDT&side=SELL&type=LIMIT&quantity=1000&price=0.83\
                &timeInForce=GTC&newClientOrderId=obsyd-1&recvWindow=10000&signature=OBSYD_SIGNATURE";
    let parsed = parse_order(ExchangeId::Binance, &post("/api/v3/order", Some(body)));
    let expected = spec(
        "ARBUSDT",
        Side::Sell,
        OrderKind::Limit,
        OrderAmount::Base(dec("1000")),
        Some("0.83"),
    );
    assert_eq!(parsed, Ok(expected));
}

#[test]
fn mexc_and_bingx_read_the_signed_url_query() {
    let mexc = "/api/v3/order?symbol=ARBUSDT&side=BUY&type=MARKET&quantity=12.50\
                &timestamp=1700000000000&recvWindow=5000&signature=OBSYD_SIGNATURE";
    let parsed = parse_order(ExchangeId::Mexc, &post(mexc, None));
    let expected = spec(
        "ARBUSDT",
        Side::Buy,
        OrderKind::Market,
        OrderAmount::Base(dec("12.5")),
        None,
    );
    assert_eq!(parsed, Ok(expected));
    let bingx = "/openApi/spot/v1/trade/order?quantity=3&side=SELL&symbol=ARB-USDT\
                 &timestamp=1700000000000&type=MARKET&signature=OBSYD_SIGNATURE";
    let parsed = parse_order(ExchangeId::Bingx, &post(bingx, None));
    let expected = spec(
        "ARB-USDT",
        Side::Sell,
        OrderKind::Market,
        OrderAmount::Base(dec("3")),
        None,
    );
    assert_eq!(parsed, Ok(expected));
}

#[test]
fn json_exchanges_read_the_signed_body() {
    let cases = [
        (
            ExchangeId::Bybit,
            "/v5/order/create",
            r#"{"category":"spot","symbol":"ARBUSDT","side":"Sell","orderType":"Market","qty":"1000","marketUnit":"baseCoin","orderLinkId":"obsyd-1"}"#,
            "ARBUSDT",
        ),
        (
            ExchangeId::Okx,
            "/api/v5/trade/order",
            r#"{"instId":"ARB-USDT","tdMode":"cash","side":"sell","ordType":"market","sz":"1000","tgtCcy":"base_ccy","clOrdId":"obsyd1"}"#,
            "ARB-USDT",
        ),
        (
            ExchangeId::Kucoin,
            "/api/v1/orders",
            r#"{"clientOid":"obsyd-1","side":"sell","symbol":"ARB-USDT","type":"market","size":"1000"}"#,
            "ARB-USDT",
        ),
        (
            ExchangeId::Gate,
            "/api/v4/spot/orders",
            r#"{"currency_pair":"ARB_USDT","side":"sell","type":"market","amount":"1000","time_in_force":"ioc","text":"t-obsyd-1"}"#,
            "ARB_USDT",
        ),
    ];
    for (exchange, path, body, symbol) in cases {
        let parsed = parse_order(exchange, &post(path, Some(body)));
        let expected = spec(
            symbol,
            Side::Sell,
            OrderKind::Market,
            OrderAmount::Base(dec("1000")),
            None,
        );
        assert_eq!(parsed, Ok(expected), "{exchange:?}");
    }
}

#[test]
fn a_gate_market_buy_spends_the_quote_amount() {
    let body = r#"{"currency_pair":"ARB_USDT","side":"buy","type":"market","amount":"820.5","time_in_force":"ioc"}"#;
    let parsed = parse_order(ExchangeId::Gate, &post("/api/v4/spot/orders", Some(body)));
    let expected = spec(
        "ARB_USDT",
        Side::Buy,
        OrderKind::Market,
        OrderAmount::Quote(dec("820.5")),
        None,
    );
    assert_eq!(parsed, Ok(expected));
}

#[test]
fn a_market_buy_in_the_quote_unit_is_not_an_order_of_the_base() {
    // Bybit and OKX buy at market in the quote currency unless the request names the base unit.
    let bybit =
        r#"{"category":"spot","symbol":"ARBUSDT","side":"Buy","orderType":"Market","qty":"1000"}"#;
    let okx =
        r#"{"instId":"ARB-USDT","tdMode":"cash","side":"buy","ordType":"market","sz":"1000"}"#;
    let malformed = Err(SignError::MalformedRequest);
    assert_eq!(
        parse_order(ExchangeId::Bybit, &post("/v5/order/create", Some(bybit))),
        malformed
    );
    assert_eq!(
        parse_order(ExchangeId::Okx, &post("/api/v5/trade/order", Some(okx))),
        malformed
    );
    let quote_unit = r#"{"category":"spot","symbol":"ARBUSDT","side":"Sell","orderType":"Market","qty":"1","marketUnit":"quoteCoin"}"#;
    assert_eq!(
        parse_order(
            ExchangeId::Bybit,
            &post("/v5/order/create", Some(quote_unit))
        ),
        malformed
    );
}

#[test]
fn unknown_repeated_or_missing_fields_are_refused() {
    let malformed = Err(SignError::MalformedRequest);
    let path = "/v5/order/create";
    let bodies = [
        // a field the core does not know (it could change what the order does)
        r#"{"category":"spot","symbol":"ARBUSDT","side":"Sell","orderType":"Limit","qty":"1","price":"1","triggerPrice":"2"}"#,
        // the same field twice: which one the exchange reads is not ours to guess
        r#"{"category":"spot","symbol":"ARBUSDT","symbol":"OPUSDT","side":"Sell","orderType":"Limit","qty":"1","price":"1"}"#,
        // a limit without its price, a market order with one
        r#"{"category":"spot","symbol":"ARBUSDT","side":"Sell","orderType":"Limit","qty":"1"}"#,
        r#"{"category":"spot","symbol":"ARBUSDT","side":"Sell","orderType":"Market","qty":"1","price":"1","marketUnit":"baseCoin"}"#,
        // not spot, a number instead of text, zero, an exponent
        r#"{"category":"linear","symbol":"ARBUSDT","side":"Sell","orderType":"Limit","qty":"1","price":"1"}"#,
        r#"{"category":"spot","symbol":"ARBUSDT","side":"Sell","orderType":"Limit","qty":1,"price":"1"}"#,
        r#"{"category":"spot","symbol":"ARBUSDT","side":"Sell","orderType":"Limit","qty":"0","price":"1"}"#,
        r#"{"category":"spot","symbol":"ARBUSDT","side":"Sell","orderType":"Limit","qty":"1e3","price":"1"}"#,
        r#"{"category":"spot","symbol":"ARBUSDT","side":"SELL","orderType":"Limit","qty":"1","price":"1"}"#,
    ];
    for body in bodies {
        assert_eq!(
            parse_order(ExchangeId::Bybit, &post(path, Some(body))),
            malformed,
            "{body}"
        );
    }
    let twice = "/api/v3/order?symbol=ARBUSDT&side=SELL&type=MARKET&quantity=1&quantity=2&signature=OBSYD_SIGNATURE";
    assert_eq!(parse_order(ExchangeId::Mexc, &post(twice, None)), malformed);
}

#[test]
fn order_fields_outside_the_signed_part_are_refused() {
    let malformed = Err(SignError::MalformedRequest);
    // Bybit signs the body of a POST, not its URL query.
    let body = r#"{"category":"spot","symbol":"ARBUSDT","side":"Sell","orderType":"Limit","qty":"1","price":"1"}"#;
    assert_eq!(
        parse_order(
            ExchangeId::Bybit,
            &post("/v5/order/create?qty=9", Some(body))
        ),
        malformed
    );
    // MEXC signs the URL query: a body beside it is not signed.
    let query =
        "/api/v3/order?symbol=ARBUSDT&side=SELL&type=MARKET&quantity=1&signature=OBSYD_SIGNATURE";
    assert_eq!(
        parse_order(ExchangeId::Mexc, &post(query, Some("quantity=9"))),
        malformed
    );
    // Binance signs the form body of a POST: a query in the URL is not signed.
    let form = "symbol=ARBUSDT&side=SELL&type=MARKET&quantity=1&signature=OBSYD_SIGNATURE";
    assert_eq!(
        parse_order(
            ExchangeId::Binance,
            &post("/api/v3/order?quantity=9", Some(form))
        ),
        malformed
    );
}

#[test]
fn htx_orders_and_other_paths_are_not_orders() {
    let body = r#"{"account-id":"1","symbol":"arbusdt","type":"sell-market","amount":"1"}"#;
    let refused = Err(SignError::OperationNotAllowed);
    assert_eq!(
        parse_order(ExchangeId::Htx, &post("/v1/order/orders/place", Some(body))),
        refused
    );
    let withdraw = r#"{"coin":"ETH"}"#;
    assert_eq!(
        parse_order(
            ExchangeId::Bybit,
            &post("/v5/asset/withdraw/create", Some(withdraw))
        ),
        refused
    );
}

#[test]
fn symbols_take_the_form_of_each_exchange() {
    let symbol = |exchange| exchange_symbol(exchange, "ARB", "USDT");
    assert_eq!(symbol(ExchangeId::Binance).as_deref(), Some("ARBUSDT"));
    assert_eq!(symbol(ExchangeId::Bybit).as_deref(), Some("ARBUSDT"));
    assert_eq!(symbol(ExchangeId::Mexc).as_deref(), Some("ARBUSDT"));
    assert_eq!(symbol(ExchangeId::Okx).as_deref(), Some("ARB-USDT"));
    assert_eq!(symbol(ExchangeId::Kucoin).as_deref(), Some("ARB-USDT"));
    assert_eq!(symbol(ExchangeId::Bingx).as_deref(), Some("ARB-USDT"));
    assert_eq!(symbol(ExchangeId::Gate).as_deref(), Some("ARB_USDT"));
    assert_eq!(symbol(ExchangeId::Htx), None);
    assert_eq!(exchange_symbol(ExchangeId::Binance, "arb", "USDT"), None);
    assert_eq!(exchange_symbol(ExchangeId::Binance, "AR-B", "USDT"), None);
}

#[test]
fn decimals_compare_by_value() {
    assert_eq!(dec("1000.00"), dec("1000"));
    assert_eq!(dec("0.830"), dec("0.83"));
    assert_eq!(Decimal::parse("1e3"), None);
    assert_eq!(Decimal::parse("-1"), None);
    assert_eq!(Decimal::parse("0"), None);
    assert_eq!(Decimal::parse(".5"), None);
    assert_eq!(dec("12.5").to_text(), "12.5");
}
