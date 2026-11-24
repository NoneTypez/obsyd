//! E01, the withdrawal reads of B01 and the funding account of E10 (OKX, KuCoin) by hand on an exchange's test network (ignored; ADR 0059). The account comes from the environment, never
//! from the code: `OBSYD_LIVE_EXCHANGE` (a ccxt id), `OBSYD_LIVE_ORIGIN` (the test network, e.g.
//! `https://api-testnet.bybit.com`; Binance's `https://testnet.binance.vision` has no `/sapi`, so its key check
//! fails there while its balance reads), `OBSYD_LIVE_KEY`, `OBSYD_LIVE_SECRET` and, for OKX and KuCoin,
//! `OBSYD_LIVE_PASSPHRASE`. The core signs only for that origin. It prints the kinds of the results, no amount.
//!
//! `OBSYD_LIVE_EXCHANGE=bybit OBSYD_LIVE_ORIGIN=https://api-testnet.bybit.com OBSYD_LIVE_KEY=… OBSYD_LIVE_SECRET=… \
//!  cargo test -p obsyd-core --test exchange_live -- --ignored --nocapture`

mod common;

use std::sync::Arc;

use common::Scratch;
use common::evm::opened_vault;
use common::node::dev_sidecar;
use obsyd_core::commands::{
    BatchLookup, BatchNode, ConnectExchange, DbAccounts, EXCHANGE_CALL_TIMEOUT, SidecarBatch,
    SidecarExchanges, check_key_with, connect_exchange_with, spot_balances_with,
};
use obsyd_core::sidecar::Sidecar;
use obsyd_core::signer::exchange::{
    ExchangeId, SignError, SigningHandler, SigningPolicy, has_transfers, sign_request,
};
use obsyd_core::vault::{Clock, SystemClock, VaultState};
use zeroize::Zeroizing;

fn variable(name: &str) -> String {
    std::env::var(name).unwrap_or_else(|_| panic!("{name} is not set"))
}

#[test]
#[ignore = "asks an exchange's test network with a key from the environment"]
fn a_test_network_account_checks_and_reads() {
    let exchange = ExchangeId::parse(&variable("OBSYD_LIVE_EXCHANGE")).expect("a ccxt id of v1");
    let origin = variable("OBSYD_LIVE_ORIGIN");
    let scratch = Scratch::new();
    let vault = Arc::new(opened_vault(&scratch));
    let request = ConnectExchange {
        exchange: exchange.as_str().to_owned(),
        label: "Live".to_owned(),
        api_key: variable("OBSYD_LIVE_KEY"),
        secret: Zeroizing::new(variable("OBSYD_LIVE_SECRET")),
        passphrase: std::env::var("OBSYD_LIVE_PASSPHRASE")
            .ok()
            .map(Zeroizing::new),
    };
    let account = connect_exchange_with(&vault, request).0.expect("connects");
    let policy = SigningPolicy::new(vec![(exchange, origin.clone())]);
    let signing_vault = Arc::clone(&vault);
    let handler = SigningHandler::new(move |id, ex, _run, wire| {
        signing_vault
            .call(|v| {
                if v.status()? != VaultState::Unlocked {
                    return Ok(Err(SignError::Locked));
                }
                let accounts = DbAccounts::new(v.store_mut().database());
                let now = SystemClock.now_ms();
                Ok(sign_request(&accounts, v, &policy, now, id, ex, wire))
            })
            .0
            .unwrap_or(Err(SignError::Locked))
    });
    let sidecar = Sidecar::start(dev_sidecar(), Arc::new(handler)).expect("the sidecar starts");
    let ask = |method: &str, params| sidecar.call(method, params, EXCHANGE_CALL_TIMEOUT);
    let node = SidecarExchanges::at(ask, &origin);
    let checked = check_key_with(&vault, &node, &account).0;
    println!(
        "key check: {:?}",
        checked.map(|p| (p.read, p.spot, p.withdraw))
    );
    let read = spot_balances_with(&vault, &node, &account).0;
    println!("balance: {:?}", read.map(|rows| rows.len()));
    // B01: the terms of a withdrawal and the history, one question each.
    let batch = SidecarBatch::new(ask, Some(origin.clone()));
    let terms = batch.terms(exchange, &account, "USDT", "ERC20");
    println!(
        "withdrawal terms: {:?}",
        terms.map(|t| t.map(|t| (t.enabled, t.step.is_some())))
    );
    let lookup = BatchLookup {
        exchange,
        account: account.clone(),
        coin: "USDT".to_owned(),
        id: None,
        client_id: "obsydlivenone".to_owned(),
        // The EIP-55 example of the standard: no such withdrawal exists.
        address: "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed".to_owned(),
        amount: "1".to_owned(),
        since_ms: SystemClock.now_ms() - 3_600_000,
    };
    let found = batch.lookup(&lookup);
    println!("withdrawal history: {:?}", found.map(|f| f.is_some()));
    // E10: the funding account of OKX and KuCoin, one question.
    if has_transfers(exchange) {
        let funding = batch.funding_free(exchange, &account, "USDT");
        println!("funding account: {:?}", funding.map(|_| "read"));
    }
}
