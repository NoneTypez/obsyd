//! B01 (ADR 0067; Q80 items 2 and 3) end to end on the exchanges: main accounts of the seven exchanges with
//! withdrawals in a vault on files, the real sidecar running ccxt, and the stub exchange that checks every signature
//! on its own. The core signs the new reads outside any run: the terms of a withdrawal of ETH on Arbitrum come back
//! exactly as each exchange recorded them, and a withdrawal is found in each account's history by the core's request
//! id or by its address and amount. HTX has no withdrawals. All keys and addresses are fictional.

mod common;

use std::fs;

use common::exchange_bench::{bench, connect, key};
use common::node::repository;
use obsyd_core::commands::{
    BatchLookup, BatchNode, BatchOutcome, SidecarBatch, WithdrawTerms, batch_timeout,
};
use obsyd_core::signer::exchange::ExchangeId;
use serde_json::Value;

const WITHDRAWING: [ExchangeId; 7] = [
    ExchangeId::Binance,
    ExchangeId::Bybit,
    ExchangeId::Okx,
    ExchangeId::Kucoin,
    ExchangeId::Gate,
    ExchangeId::Mexc,
    ExchangeId::Bingx,
];

fn expected(id: ExchangeId) -> Value {
    let path = repository()
        .join("packages/sidecar/test/fixtures/exchanges")
        .join(format!("{}.json", id.as_str()));
    let text = fs::read_to_string(path).expect("the recorded answers");
    let fixture: Value = serde_json::from_str(&text).expect("JSON");
    fixture["expected"].clone()
}

/// Plain decimal text as digits and a scale, trailing zeros of the fraction dropped.
fn amount(text: &str) -> (String, u32) {
    let (whole, fraction) = text.split_once('.').unwrap_or((text, ""));
    let fraction = fraction.trim_end_matches('0');
    let digits = format!("{whole}{fraction}");
    let digits = digits.trim_start_matches('0');
    let raw = if digits.is_empty() { "0" } else { digits };
    (
        raw.to_owned(),
        u32::try_from(fraction.len()).expect("short"),
    )
}

fn terms_of(value: &Value) -> WithdrawTerms {
    let text = |name: &str| value[name].as_str().expect("text").to_owned();
    WithdrawTerms {
        fee: amount(&text("fee")),
        min: amount(&text("min")),
        step: value["step"].as_str().map(amount),
        enabled: value["enabled"].as_bool().expect("a flag"),
    }
}

#[test]
fn the_terms_and_the_history_of_every_exchange_are_read_through_the_core() {
    let bench = bench();
    let ask = |method: &str, params| bench.sidecar.call(method, params, batch_timeout(method));
    let node = SidecarBatch::new(ask, Some(bench.stub.origin.clone()));
    for id in WITHDRAWING {
        let (api_key, secret) = key(id, "ok");
        let account = connect(&bench, id, &api_key, &secret);
        let expected = expected(id);
        let terms = node.terms(id, &account, "ETH", "ARBONE").expect("terms");
        let wanted = terms_of(&expected["withdrawTerms"]["terms"]);
        assert_eq!(terms, Some(wanted), "{id:?}");
        let query = &expected["lookup"]["query"];
        let lookup = BatchLookup {
            exchange: id,
            account: account.clone(),
            coin: "ETH".to_owned(),
            id: None,
            client_id: query["clientId"].as_str().expect("an id").to_owned(),
            address: query["address"].as_str().expect("an address").to_owned(),
            amount: query["amount"].as_str().expect("an amount").to_owned(),
            since_ms: query["since"].as_u64().expect("a time"),
        };
        let found = node.lookup(&lookup).expect("a lookup");
        let target = expected["lookup"]["found"]["id"].as_str().expect("an id");
        assert_eq!(
            found,
            Some((target.to_owned(), BatchOutcome::Confirmed)),
            "{id:?}"
        );
    }
}

#[test]
fn htx_has_no_withdrawal_terms() {
    let bench = bench();
    let ask = |method: &str, params| bench.sidecar.call(method, params, batch_timeout(method));
    let node = SidecarBatch::new(ask, Some(bench.stub.origin.clone()));
    let (api_key, secret) = key(ExchangeId::Htx, "ok");
    let account = connect(&bench, ExchangeId::Htx, &api_key, &secret);
    assert!(
        node.terms(ExchangeId::Htx, &account, "ETH", "ARBONE")
            .is_err()
    );
}
