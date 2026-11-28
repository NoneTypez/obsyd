//! The application side of runs (RN01a, ADR 0051): the USD price of a network's coin from the price cache, fresh
//! for a day at most; the sidecar's two signing methods reach their handlers.

use serde_json::json;

use super::pricing::CachedPricing;
use super::router::CoreRequests;
use crate::commands::plugins::PluginStepHandler;
use crate::commands::plugins::ctx::{CallError, PluginCallHandler};
use crate::db::test_support::memory_database;
use crate::db::{PriceUpdate, Prices, iso_utc};
use crate::runs::{Pricing, RunError, RunSigningHandler, TrialEstimateHandler};
use crate::sidecar::Handler;
use crate::sidecar::rpc::{ErrorCode, RpcError};
use crate::signer::exchange::{SignError, SigningHandler};

const NOW: u64 = 1_795_000_000_000;
const HOUR: u64 = 3_600_000;

fn eth_at(fetched_ms: u64) -> CachedPricing {
    let database = memory_database();
    let update = PriceUpdate {
        asset: "ETH".to_owned(),
        usd_raw: "300012".to_owned(),
        usd_decimals: 2,
        change_24h_bp: None,
    };
    Prices::new(database.clone())
        .write(&[update], &iso_utc(fetched_ms))
        .expect("writes");
    CachedPricing::new(database, NOW)
}

#[test]
fn a_fresh_price_of_the_native_coin_values_every_network_of_that_coin() {
    let pricing = eth_at(NOW - HOUR);
    for network in ["evm:1", "evm:42161", "evm:10", "evm:8453"] {
        let price = pricing.native_usd(network).expect(network);
        assert_eq!(price.to_text(), "3000.12");
    }
}

#[test]
fn no_price_for_a_coin_without_one_an_own_network_or_a_price_older_than_a_day() {
    let fresh = eth_at(NOW - HOUR);
    assert_eq!(
        fresh.native_usd("evm:56"),
        None,
        "BNB has no price in the cache"
    );
    assert_eq!(
        fresh.native_usd("evm:31337"),
        None,
        "own networks are not priced"
    );
    assert_eq!(fresh.native_usd("bitcoin"), None);
    assert!(
        eth_at(NOW - 24 * HOUR).native_usd("evm:1").is_some(),
        "a day old is still fresh"
    );
    assert_eq!(eth_at(NOW - 24 * HOUR - 1000).native_usd("evm:1"), None);
}

#[test]
fn the_sidecar_s_signing_methods_reach_their_handlers() {
    let router = CoreRequests::new(
        SigningHandler::new(|_, _, _, _| Err(SignError::Locked)),
        RunSigningHandler::new(|_| Err(RunError::NotAllowlisted)),
        PluginStepHandler::new(|_| Err(RunError::Paused)),
        PluginCallHandler::new(|method, _| match method {
            "account_token" => Err(CallError::HostNotAllowed),
            _ => Err(CallError::NotFound),
        }),
        TrialEstimateHandler::new(|_| Err(RunError::NoPrice)),
    );
    let exchange = router.handle(
        "sign_exchange_request",
        json!({"account": "a", "exchange": "okx", "request": {"method": "GET", "url": "https://x.test"}}),
    );
    assert_eq!(exchange, Err(RpcError::new(ErrorCode::Locked)));
    let estimate = router.handle("estimate_request", json!({}));
    assert_eq!(estimate, Err(RpcError::new(ErrorCode::InvalidParams)));
    let step = router.handle("plugin_step", json!({}));
    assert_eq!(step, Err(RpcError::new(ErrorCode::RunPaused)));
    let token = router.handle("account_token", json!({}));
    assert_eq!(token, Err(RpcError::new(ErrorCode::NotAllowlisted)));
    for method in [
        "sign_message",
        "plugin_exchange_account",
        "plugin_deposit_address",
    ] {
        let answer = router.handle(method, json!({}));
        assert_eq!(answer, Err(RpcError::new(ErrorCode::NotFound)), "{method}");
    }
    let run = router.handle("sign_request", json!({}));
    assert_eq!(run, Err(RpcError::new(ErrorCode::InvalidParams)));
    assert_eq!(
        router.handle("other", json!({})),
        Err(RpcError::new(ErrorCode::MethodNotFound))
    );
}
