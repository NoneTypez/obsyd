//! Spot orders through the real sidecar against the stub exchange (E07, ADR 0064): for each of the seven exchanges
//! with orders, «Place order» is signed by the core only inside the run that permits it and the stub checks the
//! signature the way the exchange does; a sale places one order per asset and account, an order the exchange
//! refuses (the stub refuses TIA) leaves the others done, and the secret never crosses to the sidecar. HTX has no
//! orders. Needs Node 26 on `PATH` (the sidecar and the stub run from source).

mod common;

use common::exchange_bench::{Bench, PASSPHRASE, bench, connect, key};
use obsyd_core::commands::{
    OrderRequest, OrderSide, OrderType, SaleGate, SaleItem, SaleMode, SaleRequest, SaleStatus,
    SidecarSpot, SpotError, place_order_with, preview_sale_with, run_sale_with,
};
use obsyd_core::db::{ExchangeAsset, ExchangeBalances};
use obsyd_core::sidecar::SidecarError;
use obsyd_core::signer::exchange::ExchangeId;
use obsyd_core::vault::{Clock, SystemClock};
use serde_json::Value;

const ORDERS: [ExchangeId; 7] = [
    ExchangeId::Binance,
    ExchangeId::Bybit,
    ExchangeId::Okx,
    ExchangeId::Kucoin,
    ExchangeId::Gate,
    ExchangeId::Mexc,
    ExchangeId::Bingx,
];

fn spot<'a>(
    bench: &'a Bench,
) -> SidecarSpot<impl Fn(&str, Value) -> Result<Value, SidecarError> + 'a> {
    let wait = std::time::Duration::from_secs(30);
    SidecarSpot::at(
        move |method: &str, params| bench.sidecar.call(method, params, wait),
        &bench.stub.origin,
    )
}

fn holds(bench: &Bench, account: &str) {
    let database = bench
        .vault
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("database");
    let assets = [("ARB", "1000"), ("TIA", "612.4"), ("USDT", "2000")]
        .map(|(symbol, free)| ExchangeAsset::parse(symbol, free, "0").expect("amount"));
    ExchangeBalances::new(database)
        .replace(account, &assets, "2026-11-23T10:00:00Z")
        .expect("writes");
}

fn now() -> u64 {
    SystemClock.now_ms()
}

#[test]
fn an_order_is_signed_inside_its_run_on_every_exchange_with_orders() {
    let bench = bench();
    for id in ORDERS {
        let (api_key, secret) = key(id, "ok");
        let account = connect(&bench, id, &api_key, &secret);
        holds(&bench, &account);
        let request = OrderRequest {
            account_id: account,
            base: "ARB".to_owned(),
            side: OrderSide::Sell,
            kind: OrderType::Market,
            amount: "100".to_owned(),
            price: None,
        };
        let placed = place_order_with(&bench.vault, &bench.book, &spot(&bench), &request, &now).0;
        assert!(placed.is_ok(), "{id:?}: {placed:?}");
    }
    let traffic = String::from_utf8_lossy(&bench.tap.lock().expect("tap")).into_owned();
    assert!(traffic.matches("\"exchange.order\"").count() >= 7);
    for id in ORDERS {
        let (_, secret) = key(id, "ok");
        assert!(
            !traffic.contains(&secret),
            "{id:?}: the secret is in the traffic"
        );
    }
    // OKX carries its passphrase in clear (E01); KuCoin's leaves the vault only as its HMAC.
    let kucoin = traffic
        .split('\n')
        .filter(|line| line.contains("KC-API-"))
        .collect::<String>();
    assert!(!kucoin.is_empty());
    assert!(
        !kucoin.contains(PASSPHRASE),
        "the KuCoin passphrase is in the traffic"
    );
}

#[test]
fn a_sale_leaves_the_others_done_when_the_exchange_refuses_one_order() {
    let bench = bench();
    let (api_key, secret) = key(ExchangeId::Bybit, "ok");
    let account = connect(&bench, ExchangeId::Bybit, &api_key, &secret);
    holds(&bench, &account);
    let items = ["ARB", "TIA"].map(|asset| SaleItem {
        asset: asset.to_owned(),
        mode: SaleMode::All,
        quantity: None,
    });
    let request = SaleRequest {
        exchange: "bybit".to_owned(),
        items: items.to_vec(),
    };
    let preview = preview_sale_with(&bench.vault, &spot(&bench), &request)
        .0
        .expect("previews");
    assert_eq!(preview.orders, 2);
    let gate = SaleGate::default();
    let report = run_sale_with(
        &bench.vault,
        &bench.book,
        &spot(&bench),
        &gate,
        (&request, 2),
        &now,
        &mut |_, _| (),
    )
    .0
    .expect("sells");
    let statuses: Vec<(&str, SaleStatus)> = report
        .rows
        .iter()
        .map(|r| (r.asset.as_str(), r.status))
        .collect();
    assert_eq!(
        statuses,
        [("ARB", SaleStatus::Sold), ("TIA", SaleStatus::Failed)]
    );
    assert_eq!(report.failed_orders, 1);
    assert_eq!(bench.book.active_count(), 0, "the run ended");
}

#[test]
fn htx_has_no_orders() {
    let bench = bench();
    let (api_key, secret) = key(ExchangeId::Htx, "ok");
    let account = connect(&bench, ExchangeId::Htx, &api_key, &secret);
    let request = OrderRequest {
        account_id: account,
        base: "ARB".to_owned(),
        side: OrderSide::Sell,
        kind: OrderType::Market,
        amount: "1".to_owned(),
        price: None,
    };
    let refused = place_order_with(&bench.vault, &bench.book, &spot(&bench), &request, &now).0;
    assert_eq!(refused, Err(SpotError::Unsupported));
}
