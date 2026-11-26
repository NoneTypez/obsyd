//! One spot order (EX-10, E07): the estimate follows the pair's rules and the account's balance; a placed order
//! is exactly the one its run permits, and the run ends with the exchange's answer.

use super::math::text;
use super::testing::{Bench, T0};
use super::*;
use crate::db::{RunStatus, Runs};

fn request(
    bench: &Bench,
    side: OrderSide,
    kind: OrderType,
    amount: &str,
    price: Option<&str>,
) -> OrderRequest {
    OrderRequest {
        account_id: bench.main.clone(),
        base: "ARB".to_owned(),
        side,
        kind,
        amount: amount.to_owned(),
        price: price.map(str::to_owned),
    }
}

fn usd(value: &crate::commands::wallets::UsdAmount) -> String {
    text(&(value.raw.clone(), value.decimals))
}

#[test]
fn a_market_sell_is_valued_at_the_last_price_down_to_the_step() {
    let bench = Bench::new();
    let node = bench.node();
    let sell = request(&bench, OrderSide::Sell, OrderType::Market, "1000.55", None);
    let quote = quote_with(&bench.vault, &node, &sell).0.expect("quotes");
    assert_eq!(
        usd(&quote.total),
        "820.41",
        "1000.5 × 0.82: the quantity goes down to 0.1"
    );
    assert_eq!(usd(&quote.fee), "0.82041", "0.1 %");
    assert_eq!(quote.available_asset, "ARB");
    assert_eq!(
        text(&(quote.available.raw, quote.available.decimals)),
        "1000.55"
    );
    assert!(quote.enough && !quote.below_min);
}

#[test]
fn a_limit_order_is_valued_at_its_price_and_a_buy_spends_usdt() {
    let bench = Bench::new();
    let node = bench.node();
    let limit = request(
        &bench,
        OrderSide::Sell,
        OrderType::Limit,
        "1000",
        Some("0.83"),
    );
    let quote = quote_with(&bench.vault, &node, &limit).0.expect("quotes");
    assert_eq!(
        (usd(&quote.total), usd(&quote.fee)),
        ("830".to_owned(), "0.83".to_owned())
    );
    let buy = request(&bench, OrderSide::Buy, OrderType::Market, "1000", None);
    let quote = quote_with(&bench.vault, &node, &buy).0.expect("quotes");
    assert_eq!(quote.available_asset, "USDT");
    assert!(!quote.enough, "820 USDT needed, 500 free");
    let no_price = request(&bench, OrderSide::Sell, OrderType::Limit, "1000", None);
    assert_eq!(
        quote_with(&bench.vault, &node, &no_price).0,
        Err(SpotError::BadAmount)
    );
}

#[test]
fn a_placed_order_is_the_one_its_run_permits() {
    let bench = Bench::new();
    let node = bench.node();
    let sell = request(&bench, OrderSide::Sell, OrderType::Market, "1000.55", None);
    let placed = place_with(&bench.vault, &bench.book, &node, &sell, &|| T0).0;
    assert_eq!(placed, Ok(PlacedOrder { filled: true }));
    let calls = node.placed.lock().expect("placed");
    assert_eq!(calls.len(), 1);
    assert_eq!(
        (calls[0].symbol.as_str(), calls[0].amount.as_str()),
        ("ARBUSDT", "1000.5")
    );
    let runs = Runs::new(bench.database.clone());
    let record = runs.get(&calls[0].run).expect("the run");
    assert_eq!(
        (record.status, record.actions_done, record.max_actions),
        (RunStatus::Done, 1, 1)
    );
    let events: Vec<String> = runs
        .events(&calls[0].run)
        .expect("events")
        .into_iter()
        .map(|e| e.message)
        .collect();
    assert_eq!(events[1], "signed; exchange=binance");
    assert_eq!(
        events[2],
        "order; symbol=ARBUSDT; side=sell; type=market; status=filled"
    );
    assert!(!bench.book.is_active(&calls[0].run));
}

#[test]
fn an_order_the_account_cannot_cover_or_under_the_minimum_is_not_placed() {
    let bench = Bench::new();
    let node = bench.node();
    let much = request(&bench, OrderSide::Sell, OrderType::Market, "2000", None);
    assert_eq!(
        place_with(&bench.vault, &bench.book, &node, &much, &|| T0).0,
        Err(SpotError::NotEnough)
    );
    let little = request(&bench, OrderSide::Sell, OrderType::Market, "0.05", None);
    assert_eq!(
        place_with(&bench.vault, &bench.book, &node, &little, &|| T0).0,
        Err(SpotError::BelowMin)
    );
    assert!(node.placed.lock().expect("placed").is_empty());
    assert_eq!(bench.book.active_count(), 0);
}

#[test]
fn a_refused_order_ends_its_run_failed() {
    let bench = Bench::new();
    let mut node = bench.node();
    node.rejects.push("ARBUSDT");
    let sell = request(
        &bench,
        OrderSide::Sell,
        OrderType::Limit,
        "100",
        Some("0.9"),
    );
    assert_eq!(
        place_with(&bench.vault, &bench.book, &node, &sell, &|| T0).0,
        Err(SpotError::Rejected)
    );
    let run = node.placed.lock().expect("placed")[0].run.clone();
    let record = Runs::new(bench.database.clone())
        .get(&run)
        .expect("the run");
    assert_eq!(record.status, RunStatus::Failed);
}

#[test]
fn an_unknown_account_and_htx_have_no_orders() {
    let bench = Bench::new();
    let node = bench.node();
    let mut unknown = request(&bench, OrderSide::Sell, OrderType::Market, "1", None);
    unknown.account_id = "no-such-account".to_owned();
    assert_eq!(
        quote_with(&bench.vault, &node, &unknown).0,
        Err(SpotError::UnknownAccount)
    );
    let htx = crate::db::Exchanges::new(bench.database.clone())
        .add_account(crate::db::NewExchangeAccount {
            exchange: "htx".to_owned(),
            kind: crate::db::ExchangeKind::Main,
            parent_id: None,
            label: "Main".to_owned(),
            external_id: None,
            secret_id: None,
            permissions: String::new(),
        })
        .expect("adds");
    let mut on_htx = request(&bench, OrderSide::Sell, OrderType::Market, "1", None);
    on_htx.account_id = htx;
    assert_eq!(
        quote_with(&bench.vault, &node, &on_htx).0,
        Err(SpotError::Unsupported)
    );
}

#[test]
fn an_order_sees_the_trading_account_only() {
    use crate::db::{ExchangeAsset, ExchangeBalances, ExchangeWallet};
    let bench = Bench::new();
    let node = bench.node();
    let trading = [ExchangeAsset::parse("ARB", "1000.55", "0").expect("amount")];
    let funding = [ExchangeAsset::parse("ARB", "500", "0").expect("amount")];
    ExchangeBalances::new(bench.database.clone())
        .replace_wallets(
            &bench.main,
            &[
                (ExchangeWallet::Trading, &trading[..]),
                (ExchangeWallet::Funding, &funding[..]),
            ],
            "2026-11-24T10:00:00Z",
        )
        .expect("writes");
    let sell = request(&bench, OrderSide::Sell, OrderType::Market, "1200", None);
    let quote = quote_with(&bench.vault, &node, &sell).0.expect("quotes");
    let available = text(&(quote.available.raw, quote.available.decimals));
    assert_eq!(available, "1000.55", "the funding account is not sold from");
    assert!(!quote.enough);
}
