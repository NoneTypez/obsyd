//! The signing policy of Q34 (E01, ADR 0059): the core signs only for the hosts of the exchange, only a request
//! of now, and only the reads of v1. All keys are fictional.

use super::tests::{Accounts, NOW, TestVault, case, open_policy, setup, vectors};
use super::*;

const WINDOW: u64 = 10_000;

fn exchange_of(name: &str) -> ExchangeId {
    ExchangeId::parse(name.split('-').next().expect("name")).expect("id")
}

fn try_sign(
    policy: &SigningPolicy,
    now: u64,
    name: &str,
    change: impl FnOnce(&mut WireRequest),
) -> Result<(), SignError> {
    let (vectors, mut input) = case(name);
    let (mut vault, accounts): (TestVault, Accounts) = setup(&vectors.credentials);
    change(&mut input);
    let exchange = exchange_of(name);
    sign_request(
        &accounts,
        &mut vault,
        policy,
        now,
        exchange.as_str(),
        exchange,
        input,
    )
    .map(|_| ())
}

fn at(origin: &'static str) -> impl FnOnce(&mut WireRequest) {
    move |r: &mut WireRequest| r.url = r.url.replace("https://api.example.test", origin)
}

fn names(suffix: &str) -> Vec<String> {
    let names: Vec<String> = vectors()
        .cases
        .into_iter()
        .map(|c| c.name)
        .filter(|name| name.ends_with(suffix))
        .collect();
    assert_eq!(names.len(), 8, "{suffix}");
    names
}

#[test]
fn the_deposit_address_reads_of_every_exchange_are_signed_now() {
    for name in names("-deposit") {
        assert_eq!(
            try_sign(&open_policy(), NOW, &name, |_| ()),
            Ok(()),
            "{name}"
        );
    }
}

#[test]
fn the_balance_reads_of_every_exchange_are_signed_now() {
    for name in names("-get") {
        assert_eq!(
            try_sign(&open_policy(), NOW, &name, |_| ()),
            Ok(()),
            "{name}"
        );
    }
}

/// The reads of a batch (B01, ADR 0067): the terms of a withdrawal on six exchanges (KuCoin's are public) and the
/// withdrawal history on seven.
#[test]
fn the_withdrawal_terms_and_history_reads_of_a_batch_are_signed() {
    let of = |suffix: &str| -> Vec<String> {
        vectors()
            .cases
            .into_iter()
            .map(|c| c.name)
            .filter(|name| name.ends_with(suffix))
            .collect()
    };
    let (terms, history) = (of("-terms"), of("-history"));
    assert_eq!((terms.len(), history.len()), (6, 7));
    for name in terms.into_iter().chain(history) {
        assert_eq!(
            try_sign(&open_policy(), NOW, &name, |_| ()),
            Ok(()),
            "{name}"
        );
    }
}

#[test]
fn orders_and_other_writes_are_refused_outside_a_run() {
    for name in names("-post") {
        let result = try_sign(&open_policy(), NOW, &name, |_| ());
        assert_eq!(result, Err(SignError::OperationNotAllowed), "{name}");
    }
}

#[test]
fn a_malformed_withdrawal_a_transfer_or_an_unlisted_read_is_refused() {
    // A withdrawal path with anything but the fields of a withdrawal (here: none, and a query the form body
    // does not cover) is not read as one.
    let withdraw = try_sign(&open_policy(), NOW, "binance-get", |r| {
        r.method = "POST".into();
        r.url = r
            .url
            .replace("/api/v3/account", "/sapi/v1/capital/withdraw/apply");
    });
    assert_eq!(withdraw, Err(SignError::MalformedRequest));
    let transfer = try_sign(&open_policy(), NOW, "binance-get", |r| {
        r.method = "POST".into();
        r.url = r.url.replace("/api/v3/account", "/sapi/v1/asset/transfer");
    });
    assert_eq!(transfer, Err(SignError::OperationNotAllowed));
    let trades = try_sign(&open_policy(), NOW, "binance-get", |r| {
        r.url = r.url.replace("/api/v3/account", "/api/v3/myTrades");
    });
    assert_eq!(trades, Err(SignError::OperationNotAllowed));
    let deeper = try_sign(&open_policy(), NOW, "htx-get", |r| {
        r.url = r.url.replace("/100009/balance", "/x/balance");
    });
    assert_eq!(deeper, Err(SignError::OperationNotAllowed));
}

#[test]
fn production_signs_for_the_hosts_of_the_exchanges_only() {
    let production = SigningPolicy::production();
    assert_eq!(
        try_sign(&production, NOW, "binance-get", |_| ()),
        Err(SignError::HostNotAllowed)
    );
    let binance = try_sign(
        &production,
        NOW,
        "binance-get",
        at("https://api.binance.com"),
    );
    assert_eq!(binance, Ok(()));
    let plain = try_sign(
        &production,
        NOW,
        "binance-get",
        at("http://api.binance.com"),
    );
    assert_eq!(plain, Err(SignError::HostNotAllowed));
    let foreign = try_sign(&production, NOW, "binance-get", at("https://www.okx.com"));
    assert_eq!(foreign, Err(SignError::HostNotAllowed));
    let lookalike = try_sign(
        &production,
        NOW,
        "binance-get",
        at("https://api.binance.com.evil.test"),
    );
    assert_eq!(lookalike, Err(SignError::HostNotAllowed));
}

#[test]
fn production_knows_one_https_origin_per_exchange() {
    let expected = [
        "https://api.binance.com",
        "https://api.bybit.com",
        "https://www.okx.com",
        "https://api.kucoin.com",
        "https://api.gateio.ws",
        "https://api.mexc.com",
        "https://open-api.bingx.com",
        "https://api.huobi.pro",
    ];
    let production = SigningPolicy::production();
    for (id, origin) in ExchangeId::ALL.into_iter().zip(expected) {
        assert_eq!(production.origins(id), [origin], "{}", id.as_str());
    }
}

#[test]
fn a_request_older_or_newer_than_the_window_is_refused() {
    for name in names("-get") {
        // Gate and HTX send whole seconds: the window holds from the second the request names.
        for now in [NOW - WINDOW, NOW + WINDOW] {
            assert_eq!(
                try_sign(&open_policy(), now, &name, |_| ()),
                Ok(()),
                "{name} {now}"
            );
        }
        for now in [NOW - WINDOW - 1_000, NOW + WINDOW + 1_000] {
            let result = try_sign(&open_policy(), now, &name, |_| ());
            assert_eq!(result, Err(SignError::StaleTimestamp), "{name} {now}");
        }
    }
}

#[test]
fn a_receive_window_longer_than_the_signing_window_is_refused() {
    let binance = try_sign(&open_policy(), NOW, "binance-get", |r| {
        r.url = r.url.replace("recvWindow=10000", "recvWindow=60000");
    });
    assert_eq!(binance, Err(SignError::StaleTimestamp));
    let bybit = try_sign(&open_policy(), NOW, "bybit-get", |r| {
        r.headers
            .insert("X-BAPI-RECV-WINDOW".into(), "10001".into());
    });
    assert_eq!(bybit, Err(SignError::StaleTimestamp));
    let mexc = try_sign(&open_policy(), NOW, "mexc-get", |r| {
        r.url = r.url.replace("recvWindow=5000", "recvWindow=600000");
    });
    assert_eq!(mexc, Err(SignError::StaleTimestamp));
}

#[test]
fn a_request_without_a_readable_time_is_malformed() {
    let binance = try_sign(&open_policy(), NOW, "binance-get", |r| {
        r.url = r.url.replace("timestamp=1700000000000&", "");
    });
    assert_eq!(binance, Err(SignError::MalformedRequest));
    let okx = try_sign(&open_policy(), NOW, "okx-get", |r| {
        r.headers
            .insert("OK-ACCESS-TIMESTAMP".into(), "yesterday".into());
    });
    assert_eq!(okx, Err(SignError::MalformedRequest));
    let gate = try_sign(&open_policy(), NOW, "gate-get", |r| {
        r.headers.insert("Timestamp".into(), "-1".into());
    });
    assert_eq!(gate, Err(SignError::MalformedRequest));
}

fn withdrawals() -> Vec<String> {
    let names: Vec<String> = vectors()
        .cases
        .into_iter()
        .map(|c| c.name)
        .filter(|name| name.contains("-withdraw-"))
        .collect();
    assert_eq!(names.len(), 21);
    names
}

#[test]
fn a_withdrawal_is_never_signed_outside_a_run() {
    for name in withdrawals() {
        assert_eq!(
            try_sign(&open_policy(), NOW, &name, |_| ()),
            Err(SignError::OperationNotAllowed),
            "{name}"
        );
    }
}

#[test]
fn the_policy_reads_a_withdrawal_from_the_request() {
    for name in withdrawals() {
        let (_, input) = case(&name);
        let operation = open_policy().check(exchange_of(&name), &input, NOW);
        assert!(
            matches!(operation, Ok(Operation::Withdraw(_))),
            "{name}: {operation:?}"
        );
    }
}

#[test]
fn a_withdrawal_of_htx_is_not_an_operation_the_core_signs() {
    let (_, mut input) = case("htx-post");
    let path = "/v1/order/orders/59378/submitcancel";
    assert!(input.url.contains(path));
    input.url = input.url.replace(path, "/v1/dw/withdraw/api/create");
    assert_eq!(
        open_policy().check(ExchangeId::Htx, &input, NOW),
        Err(SignError::OperationNotAllowed)
    );
}
