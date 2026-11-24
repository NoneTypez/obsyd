//! A transfer between the accounts of one exchange account as the core reads it from the request it signs (E10,
//! ADR 0068): only from the trading account to the funding account of the same account, with the core's id.
//! Every change that would move the coin elsewhere or otherwise is refused.

use std::collections::BTreeMap;

use super::order::Decimal;
use super::transfer::{TransferSpec, has_transfers, is_transfer, parse_transfer};
use super::{ExchangeId, SignError, WireRequest};

const BASE: &str = "https://api.example.test";
const OKX: &str = "/api/v5/asset/transfer";
const OKX_BODY: &str = r#"{"ccy":"ETH","amt":"0.2502","type":"0","from":"18","to":"6","clientId":"t0000000000000001"}"#;
const KUCOIN: &str = "/api/v3/accounts/universal-transfer";
const KUCOIN_BODY: &str = r#"{"currency":"ETH","amount":"0.2502","type":"INTERNAL","fromAccountType":"TRADE","toAccountType":"MAIN","clientOid":"t0000000000000001"}"#;

fn post(path: &str, body: &str) -> WireRequest {
    WireRequest {
        method: "POST".to_owned(),
        url: format!("{BASE}{path}"),
        headers: BTreeMap::new(),
        body: Some(body.to_owned()),
    }
}

fn spec(coin: &str, amount: &str) -> TransferSpec {
    TransferSpec {
        coin: coin.to_owned(),
        amount: Decimal::parse(amount).expect("a plain decimal"),
        client_id: "t0000000000000001".to_owned(),
    }
}

fn refused(exchange: ExchangeId, path: &str, body: &str) {
    assert_eq!(
        parse_transfer(exchange, &post(path, body)),
        Err(SignError::MalformedRequest),
        "{exchange:?} {body}"
    );
}

#[test]
fn okx_and_kucoin_read_the_signed_json_body() {
    let parsed = parse_transfer(ExchangeId::Okx, &post(OKX, OKX_BODY));
    assert_eq!(parsed, Ok(spec("ETH", "0.2502")));
    let parsed = parse_transfer(ExchangeId::Kucoin, &post(KUCOIN, KUCOIN_BODY));
    assert_eq!(parsed, Ok(spec("ETH", "0.2502")));
}

#[test]
fn only_trading_to_funding_of_the_same_account_is_a_transfer() {
    let okx = [
        (r#""from":"18","to":"6""#, r#""from":"6","to":"18""#),
        (r#""type":"0""#, r#""type":"1""#),
        (r#""type":"0""#, r#""type":"2""#),
        (r#""to":"6""#, r#""to":"18""#),
    ];
    for (from, to) in okx {
        refused(ExchangeId::Okx, OKX, &OKX_BODY.replace(from, to));
    }
    let kucoin = [
        (
            r#""fromAccountType":"TRADE""#,
            r#""fromAccountType":"MAIN""#,
        ),
        (r#""toAccountType":"MAIN""#, r#""toAccountType":"TRADE""#),
        (r#""type":"INTERNAL""#, r#""type":"PARENT_TO_SUB""#),
        (r#""toAccountType":"MAIN""#, r#""toAccountType":"CONTRACT""#),
    ];
    for (from, to) in kucoin {
        refused(ExchangeId::Kucoin, KUCOIN, &KUCOIN_BODY.replace(from, to));
    }
}

#[test]
fn a_sub_account_a_tag_or_any_unknown_field_is_refused() {
    for extra in [
        r#""subAcct":"fictional""#,
        r#""loanTrans":"true""#,
        r#""omitPosRisk":"true""#,
    ] {
        refused(
            ExchangeId::Okx,
            OKX,
            &OKX_BODY.replace('}', &format!(",{extra}}}")),
        );
    }
    for extra in [
        r#""toUserId":"100000001""#,
        r#""fromUserId":"100000001""#,
        r#""toAccountTag":"BTC-USDT""#,
        r#""fromAccountTag":"BTC-USDT""#,
    ] {
        let body = KUCOIN_BODY.replace('}', &format!(",{extra}}}"));
        refused(ExchangeId::Kucoin, KUCOIN, &body);
    }
}

#[test]
fn a_transfer_without_its_fixed_fields_or_its_id_is_refused() {
    for gone in [r#""type":"0","#, r#""from":"18","#, r#""to":"6","#] {
        refused(ExchangeId::Okx, OKX, &OKX_BODY.replace(gone, ""));
    }
    refused(
        ExchangeId::Okx,
        OKX,
        &OKX_BODY.replace(r#","clientId":"t0000000000000001""#, ""),
    );
    refused(
        ExchangeId::Kucoin,
        KUCOIN,
        &KUCOIN_BODY.replace(r#","clientOid":"t0000000000000001""#, ""),
    );
}

#[test]
fn a_field_twice_a_number_or_a_query_is_refused() {
    refused(
        ExchangeId::Okx,
        OKX,
        &OKX_BODY.replace('}', r#","amt":"9"}"#),
    );
    refused(
        ExchangeId::Okx,
        OKX,
        &OKX_BODY.replace(r#""amt":"0.2502""#, r#""amt":0.2502"#),
    );
    let mut in_query = post(OKX, OKX_BODY);
    in_query.url.push_str("?amt=9");
    assert_eq!(
        parse_transfer(ExchangeId::Okx, &in_query),
        Err(SignError::MalformedRequest)
    );
}

#[test]
fn an_amount_that_is_not_a_plain_positive_decimal_is_refused() {
    for amount in ["0", "-1", "1e3", "", "0.1.2", " 1"] {
        let body = OKX_BODY.replace("0.2502", amount);
        refused(ExchangeId::Okx, OKX, &body);
    }
}

#[test]
fn a_coin_or_an_id_with_other_signs_is_refused() {
    refused(
        ExchangeId::Okx,
        OKX,
        &OKX_BODY.replace(r#""ETH""#, r#""ETH:1""#),
    );
    let long = "t".repeat(33);
    refused(
        ExchangeId::Okx,
        OKX,
        &OKX_BODY.replace("t0000000000000001", &long),
    );
    refused(
        ExchangeId::Kucoin,
        KUCOIN,
        &KUCOIN_BODY.replace("t0000000000000001", "t-1"),
    );
}

#[test]
fn only_okx_and_kucoin_have_the_transfer_path() {
    assert!(is_transfer(ExchangeId::Okx, "POST", OKX));
    assert!(is_transfer(ExchangeId::Kucoin, "POST", KUCOIN));
    assert!(!is_transfer(ExchangeId::Okx, "GET", OKX));
    assert!(!is_transfer(ExchangeId::Okx, "POST", KUCOIN));
    assert!(!is_transfer(
        ExchangeId::Kucoin,
        "POST",
        "/api/v2/accounts/inner-transfer"
    ));
    for exchange in ExchangeId::ALL {
        let expected = matches!(exchange, ExchangeId::Okx | ExchangeId::Kucoin);
        assert_eq!(has_transfers(exchange), expected, "{exchange:?}");
    }
    assert_eq!(
        parse_transfer(ExchangeId::Binance, &post(OKX, OKX_BODY)),
        Err(SignError::OperationNotAllowed)
    );
}
