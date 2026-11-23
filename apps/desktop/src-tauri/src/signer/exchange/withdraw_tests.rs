//! A withdrawal as the core reads it from the request it signs (E06, ADR 0065). The requests are the ones the
//! sidecar writes (the vectors); every change of one that would pay out elsewhere or otherwise is refused.
//! All addresses are fictional.

use std::collections::BTreeMap;

use super::networks::names_network;
use super::order::Decimal;
use super::withdraw::{WithdrawSpec, is_withdrawal, parse_withdrawal, takes_client_id};
use super::{ExchangeId, SignError, WireRequest};

const BASE: &str = "https://api.example.test";
const ADDRESS: &str = "0x00000000000000000000000000000000000E0601";

fn post(path_and_query: &str, body: Option<&str>) -> WireRequest {
    WireRequest {
        method: "POST".to_owned(),
        url: format!("{BASE}{path_and_query}"),
        headers: BTreeMap::new(),
        body: body.map(str::to_owned),
    }
}

fn spec(coin: &str, chain: &str, amount: &str, client_id: Option<&str>) -> WithdrawSpec {
    WithdrawSpec {
        coin: coin.to_owned(),
        chain: chain.to_owned(),
        address: ADDRESS.to_owned(),
        amount: Decimal::parse(amount).expect("a plain decimal"),
        client_id: client_id.map(str::to_owned),
    }
}

const BINANCE: &str = "/sapi/v1/capital/withdraw/apply";
const BINANCE_BODY: &str = "timestamp=1700000000000&coin=ETH&network=ARBITRUM\
    &address=0x00000000000000000000000000000000000E0601&amount=0.25&withdrawOrderId=w0000000000000001\
    &walletType=0&recvWindow=10000&signature=OBSYD_SIGNATURE";
const MEXC: &str = "/api/v3/capital/withdraw?coin=ETH&netWork=ARB\
    &address=0x00000000000000000000000000000000000E0601&amount=0.25&withdrawOrderId=w0000000000000001\
    &timestamp=1700000000000&recvWindow=5000&signature=OBSYD_SIGNATURE";
const BINGX: &str = "/openApi/wallets/v1/capital/withdraw/apply\
    ?address=0x00000000000000000000000000000000000E0601&amount=0.25&coin=ETH&network=ARB\
    &timestamp=1700000000000&walletType=1&withdrawOrderId=w0000000000000001&signature=OBSYD_SIGNATURE";
const BYBIT: &str = "/v5/asset/withdraw/create";
const BYBIT_BODY: &str = r#"{"coin":"ETH","chain":"ARBI","address":"0x00000000000000000000000000000000000E0601","amount":"0.25","timestamp":1700000000000,"forceChain":1,"accountType":"UTA","requestId":"w0000000000000001"}"#;
const OKX: &str = "/api/v5/asset/withdrawal";
const OKX_BODY: &str = r#"{"ccy":"ETH","amt":"0.25","dest":"4","toAddr":"0x00000000000000000000000000000000000E0601","chain":"ETH-Arbitrum One","clientId":"w0000000000000001"}"#;
const KUCOIN: &str = "/api/v3/withdrawals";
const KUCOIN_BODY: &str = r#"{"currency":"ETH","toAddress":"0x00000000000000000000000000000000000E0601","amount":"0.25","withdrawType":"ADDRESS","chain":"arbitrum"}"#;
const GATE: &str = "/api/v4/withdrawals";
const GATE_BODY: &str = r#"{"currency":"ETH","address":"0x00000000000000000000000000000000000E0601","amount":"0.25","chain":"ARBEVM","withdraw_order_id":"w0000000000000001"}"#;

const ID: Option<&str> = Some("w0000000000000001");

#[test]
fn binance_reads_the_signed_form_body() {
    let parsed = parse_withdrawal(ExchangeId::Binance, &post(BINANCE, Some(BINANCE_BODY)));
    assert_eq!(parsed, Ok(spec("ETH", "ARBITRUM", "0.25", ID)));
}

#[test]
fn mexc_and_bingx_read_the_signed_url_query() {
    let parsed = parse_withdrawal(ExchangeId::Mexc, &post(MEXC, None));
    assert_eq!(parsed, Ok(spec("ETH", "ARB", "0.25", ID)));
    let parsed = parse_withdrawal(ExchangeId::Bingx, &post(BINGX, None));
    assert_eq!(parsed, Ok(spec("ETH", "ARB", "0.25", ID)));
}

#[test]
fn json_exchanges_read_the_signed_body() {
    let cases = [
        (ExchangeId::Bybit, BYBIT, BYBIT_BODY, "ARBI", ID),
        (ExchangeId::Okx, OKX, OKX_BODY, "ETH-Arbitrum One", ID),
        (ExchangeId::Kucoin, KUCOIN, KUCOIN_BODY, "arbitrum", None),
        (ExchangeId::Gate, GATE, GATE_BODY, "ARBEVM", ID),
    ];
    for (exchange, path, body, chain, id) in cases {
        let parsed = parse_withdrawal(exchange, &post(path, Some(body)));
        assert_eq!(parsed, Ok(spec("ETH", chain, "0.25", id)), "{exchange:?}");
    }
}

#[test]
fn kucoin_is_the_one_exchange_without_an_id_of_the_request() {
    for exchange in ExchangeId::ALL {
        let expected = !matches!(exchange, ExchangeId::Kucoin | ExchangeId::Htx);
        assert_eq!(takes_client_id(exchange), expected, "{exchange:?}");
    }
}

fn refused(exchange: ExchangeId, path: &str, body: Option<&str>) {
    let parsed = parse_withdrawal(exchange, &post(path, body));
    assert_eq!(
        parsed,
        Err(SignError::MalformedRequest),
        "{exchange:?} {path} {body:?}"
    );
}

#[test]
fn a_memo_a_tag_or_any_unknown_field_in_a_form_is_refused() {
    for extra in [
        "addressTag=7",
        "transactionFeeFlag=true",
        "name=x",
        "memo=7",
    ] {
        let body = BINANCE_BODY.replace("&walletType=0", &format!("&walletType=0&{extra}"));
        refused(ExchangeId::Binance, BINANCE, Some(&body));
    }
    refused(
        ExchangeId::Mexc,
        &MEXC.replace("&timestamp", "&memo=7&timestamp"),
        None,
    );
    refused(
        ExchangeId::Bingx,
        &BINGX.replace("&coin", "&addressTag=7&coin"),
        None,
    );
}

#[test]
fn a_memo_a_fee_switch_or_an_inner_transfer_in_a_json_body_is_refused() {
    let cases = [
        (ExchangeId::Bybit, BYBIT, BYBIT_BODY, r#""tag":"7""#),
        (ExchangeId::Bybit, BYBIT, BYBIT_BODY, r#""feeType":1"#),
        (ExchangeId::Okx, OKX, OKX_BODY, r#""fee":"0.1""#),
        (ExchangeId::Okx, OKX, OKX_BODY, r#""areaCode":"7""#),
        (ExchangeId::Kucoin, KUCOIN, KUCOIN_BODY, r#""memo":"7""#),
        (ExchangeId::Kucoin, KUCOIN, KUCOIN_BODY, r#""isInner":true"#),
        (
            ExchangeId::Kucoin,
            KUCOIN,
            KUCOIN_BODY,
            r#""feeDeductType":"INTERNAL""#,
        ),
        (ExchangeId::Gate, GATE, GATE_BODY, r#""memo":"7""#),
    ];
    for (exchange, path, body, extra) in cases {
        let with = body.replacen('{', &format!("{{{extra},"), 1);
        refused(exchange, path, Some(&with));
    }
}

#[test]
fn a_payout_that_is_not_on_chain_from_the_read_account_is_refused() {
    refused(
        ExchangeId::Binance,
        BINANCE,
        Some(&BINANCE_BODY.replace("walletType=0", "walletType=1")),
    );
    refused(
        ExchangeId::Binance,
        BINANCE,
        Some(&BINANCE_BODY.replace("&walletType=0", "")),
    );
    refused(
        ExchangeId::Bingx,
        &BINGX.replace("walletType=1", "walletType=3"),
        None,
    );
    for change in [
        (r#""forceChain":1"#, r#""forceChain":2"#),
        (r#""forceChain":1"#, r#""forceChain":0"#),
        (r#""accountType":"UTA""#, r#""accountType":"FUND""#),
        (r#","forceChain":1"#, ""),
    ] {
        refused(
            ExchangeId::Bybit,
            BYBIT,
            Some(&BYBIT_BODY.replace(change.0, change.1)),
        );
    }
    refused(
        ExchangeId::Okx,
        OKX,
        Some(&OKX_BODY.replace(r#""dest":"4""#, r#""dest":"3""#)),
    );
    refused(
        ExchangeId::Kucoin,
        KUCOIN,
        Some(&KUCOIN_BODY.replace("ADDRESS", "UID")),
    );
}

#[test]
fn a_withdrawal_without_its_network_or_its_id_is_refused() {
    refused(
        ExchangeId::Binance,
        BINANCE,
        Some(&BINANCE_BODY.replace("&network=ARBITRUM", "")),
    );
    refused(
        ExchangeId::Binance,
        BINANCE,
        Some(&BINANCE_BODY.replace("&withdrawOrderId=w0000000000000001", "")),
    );
    refused(ExchangeId::Mexc, &MEXC.replace("&netWork=ARB", ""), None);
    refused(
        ExchangeId::Okx,
        OKX,
        Some(&OKX_BODY.replace(r#","clientId":"w0000000000000001""#, "")),
    );
    refused(
        ExchangeId::Gate,
        GATE,
        Some(&GATE_BODY.replace(r#""chain":"ARBEVM","#, "")),
    );
    refused(
        ExchangeId::Kucoin,
        KUCOIN,
        Some(&KUCOIN_BODY.replace(r#","chain":"arbitrum""#, "")),
    );
}

#[test]
fn a_field_twice_or_outside_the_signed_part_is_refused() {
    let twice = format!("{BINANCE_BODY}&address=0x00000000000000000000000000000000000E0699");
    refused(ExchangeId::Binance, BINANCE, Some(&twice));
    let in_url = format!("{BINANCE}?address=0x00000000000000000000000000000000000E0699");
    refused(ExchangeId::Binance, &in_url, Some(BINANCE_BODY));
    refused(
        ExchangeId::Mexc,
        MEXC,
        Some("address=0x00000000000000000000000000000000000E0699"),
    );
    let twice = OKX_BODY.replacen(
        '{',
        r#"{"toAddr":"0x00000000000000000000000000000000000E0699","#,
        1,
    );
    refused(ExchangeId::Okx, OKX, Some(&twice));
    let in_url = format!("{GATE}?address=0x00000000000000000000000000000000000E0699");
    refused(ExchangeId::Gate, &in_url, Some(GATE_BODY));
    refused(ExchangeId::Gate, GATE, Some(&format!("[{GATE_BODY}]")));
    let nested = GATE_BODY.replace(r#""chain":"ARBEVM""#, r#""chain":{"a":"ARBEVM"}"#);
    refused(ExchangeId::Gate, GATE, Some(&nested));
}

#[test]
fn an_amount_that_is_not_a_plain_positive_decimal_is_refused() {
    for amount in ["0", "0.0", "-1", "1e3", "0x10", "", "1,5", " 1"] {
        let body = BINANCE_BODY.replace("amount=0.25", &format!("amount={amount}"));
        refused(ExchangeId::Binance, BINANCE, Some(&body));
    }
    // A number in JSON is not exact text: only the time and Bybit's `forceChain` may be numbers.
    refused(
        ExchangeId::Bybit,
        BYBIT,
        Some(&BYBIT_BODY.replace(r#""amount":"0.25""#, r#""amount":0.25"#)),
    );
    refused(
        ExchangeId::Gate,
        GATE,
        Some(&GATE_BODY.replace(r#""amount":"0.25""#, r#""amount":1"#)),
    );
}

#[test]
fn an_address_with_a_tag_or_other_signs_is_refused() {
    for address in [
        "0x00000000000000000000000000000000000E0601:7",
        "0x00000000000000000000000000000000000E0601 ",
        "",
        "0x0000%2C",
    ] {
        let body = OKX_BODY.replace(ADDRESS, address);
        refused(ExchangeId::Okx, OKX, Some(&body));
    }
}

#[test]
fn only_the_withdrawal_path_of_an_exchange_with_withdrawals_is_one() {
    assert!(is_withdrawal(ExchangeId::Okx, "POST", OKX));
    assert!(!is_withdrawal(ExchangeId::Okx, "GET", OKX));
    assert!(!is_withdrawal(ExchangeId::Okx, "POST", BYBIT));
    let htx = "/v1/dw/withdraw/api/create";
    assert!(!is_withdrawal(ExchangeId::Htx, "POST", htx));
    let body = r#"{"address":"0x00000000000000000000000000000000000E0601","currency":"eth","amount":"0.25"}"#;
    assert_eq!(
        parse_withdrawal(ExchangeId::Htx, &post(htx, Some(body))),
        Err(SignError::OperationNotAllowed)
    );
    assert_eq!(
        parse_withdrawal(
            ExchangeId::Okx,
            &post("/api/v5/asset/transfer", Some(OKX_BODY))
        ),
        Err(SignError::OperationNotAllowed)
    );
}

#[test]
fn the_core_knows_each_network_by_the_names_exchanges_give_it() {
    let arbitrum = [
        "ARBITRUM",
        "ARBI",
        "ETH-Arbitrum One",
        "arbitrum",
        "ARBEVM",
        "ARB",
        "ARBONE",
    ];
    for chain in arbitrum {
        assert!(names_network("evm:42161", "ETH", chain), "{chain}");
    }
    let named = [
        ("evm:1", "USDC", "ETH"),
        ("evm:1", "USDC", "USDC-ERC20"),
        ("evm:1", "ETH", "ERC20"),
        ("evm:56", "BNB", "BSC"),
        ("evm:56", "BNB", "BEP20"),
        ("evm:10", "ETH", "OPETH"),
        ("evm:10", "ETH", "ETH-Optimism"),
        ("evm:8453", "ETH", "BASEEVM"),
        ("bitcoin", "BTC", "BTC-Bitcoin"),
        ("solana", "SOL", "SOL-Solana"),
        ("cosmos", "ATOM", "ATOM-Cosmos"),
        ("ton", "TON", "TONCOIN"),
        ("sui", "SUI", "SUI"),
    ];
    for (network, coin, chain) in named {
        assert!(names_network(network, coin, chain), "{network} {chain}");
    }
}

#[test]
fn a_name_of_another_network_or_an_unknown_one_is_not_the_network() {
    let other = [
        ("evm:42161", "ETH", "ETH"),
        ("evm:42161", "ETH", "ETH-ERC20"),
        ("evm:42161", "ETH", "OPTIMISM"),
        ("evm:1", "ETH", "ARBITRUM"),
        ("evm:1", "USDC", "TRC20"),
        ("evm:1", "USDC", "USDC-TRC20"),
        ("evm:1", "ETH", "USDC-ERC20x"),
        ("evm:1", "ETH", ""),
        ("solana", "SOL", "BSC"),
        ("evm:137", "POL", "MATIC"),
        ("evm:1", "ETH", "ETH-"),
    ];
    for (network, coin, chain) in other {
        assert!(!names_network(network, coin, chain), "{network} {chain}");
    }
}
