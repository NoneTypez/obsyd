//! Runs of exchange orders (E07, ADR 0064): a permit names every order the core may sign; each is signed once,
//! counted as an action with its estimated fee, and nothing else gets through.

use super::orders::{OrderEnd, PermittedOrder};
use super::testing::Bench;
use super::*;
use crate::db::{RunStatus, Runs};
use crate::limits::Usd;
use crate::signer::exchange::{
    Decimal, ExchangeId, OrderAmount, OrderKind, OrderSpec, Side, SignError,
};

pub(super) fn sell(symbol: &str, qty: &str) -> OrderSpec {
    OrderSpec {
        symbol: symbol.to_owned(),
        side: Side::Sell,
        kind: OrderKind::Market,
        amount: OrderAmount::Base(Decimal::parse(qty).expect("qty")),
        price: None,
    }
}

fn permitted(account: &str, order: OrderSpec, fee: &str) -> PermittedOrder {
    PermittedOrder {
        account: account.to_owned(),
        exchange: ExchangeId::Binance,
        order,
        fee_usd: Usd::parse(fee).expect("fee"),
    }
}

pub(super) fn two_orders(bench: &Bench) -> String {
    let orders = vec![
        permitted("acc-1", sell("ARBUSDT", "1000"), "0.82"),
        permitted("acc-2", sell("ARBUSDT", "500"), "0.41"),
    ];
    bench
        .book
        .approve_orders(&bench.database, orders, bench.now())
        .expect("approves")
}

pub(super) fn admit(
    bench: &Bench,
    run: &str,
    account: &str,
    order: &OrderSpec,
) -> Result<(), SignError> {
    bench.book.admit_order(
        &bench.database,
        run,
        account,
        ExchangeId::Binance,
        order,
        bench.now(),
    )
}

#[test]
fn a_permitted_order_is_admitted_once_and_counted_with_its_fee() {
    let bench = Bench::new();
    let run = two_orders(&bench);
    assert_eq!(
        admit(&bench, &run, "acc-1", &sell("ARBUSDT", "1000.0")),
        Ok(())
    );
    assert_eq!(
        admit(&bench, &run, "acc-1", &sell("ARBUSDT", "1000")),
        Err(SignError::OrderMismatch),
        "signed once"
    );
    let tally = bench.book.tally(&run).expect("goes on");
    assert_eq!(
        (tally.actions(), tally.spent().to_text()),
        (1, "0.82".to_owned())
    );
    let record = Runs::new(bench.database.clone()).get(&run).expect("reads");
    assert_eq!(record.status, RunStatus::Running);
    assert_eq!(record.actions_done, 1);
}

#[test]
fn anything_but_a_permitted_order_is_refused() {
    let bench = Bench::new();
    let run = two_orders(&bench);
    let mismatch = Err(SignError::OrderMismatch);
    assert_eq!(
        admit(&bench, &run, "acc-1", &sell("ARBUSDT", "1001")),
        mismatch
    );
    assert_eq!(
        admit(&bench, &run, "acc-1", &sell("OPUSDT", "1000")),
        mismatch
    );
    assert_eq!(
        admit(&bench, &run, "acc-2", &sell("ARBUSDT", "1000")),
        mismatch
    );
    let mut buy = sell("ARBUSDT", "1000");
    buy.side = Side::Buy;
    assert_eq!(admit(&bench, &run, "acc-1", &buy), mismatch);
    let other = bench.book.admit_order(
        &bench.database,
        &run,
        "acc-1",
        ExchangeId::Okx,
        &sell("ARBUSDT", "1000"),
        bench.now(),
    );
    assert_eq!(other, mismatch);
    assert_eq!(
        admit(&bench, &run, "acc-9", &sell("ARBUSDT", "1000")),
        Err(SignError::RunNotAllowed),
        "an account outside the run"
    );
    assert_eq!(
        admit(&bench, "no-such-run", "acc-1", &sell("ARBUSDT", "1000")),
        Err(SignError::RunNotAllowed)
    );
    assert_eq!(bench.book.tally(&run).expect("goes on").actions(), 0);
}

#[test]
fn a_run_past_its_hour_signs_nothing() {
    let bench = Bench::new();
    let run = two_orders(&bench);
    bench.clock.advance_ms(3_600_000);
    assert_eq!(
        admit(&bench, &run, "acc-1", &sell("ARBUSDT", "1000")),
        Err(SignError::RunStopped)
    );
    let record = Runs::new(bench.database.clone()).get(&run).expect("reads");
    assert_eq!(record.status, RunStatus::Limit);
    assert_eq!(record.stop_reason.as_deref(), Some("deadline"));
}

#[test]
fn a_finished_run_signs_nothing_and_says_how_it_ended() {
    let bench = Bench::new();
    let run = two_orders(&bench);
    assert_eq!(
        admit(&bench, &run, "acc-1", &sell("ARBUSDT", "1000")),
        Ok(())
    );
    let line = Line::new(Level::Info, &Word::of("order"), Key::Order)
        .with("symbol", Var::asset("ARBUSDT"))
        .with("status", Var::word(&Word::of("filled")));
    bench
        .book
        .order_result(&bench.database, &run, &line, bench.now());
    bench
        .book
        .finish_orders(&bench.database, &run, OrderEnd::Stopped, bench.now());
    assert_eq!(
        admit(&bench, &run, "acc-2", &sell("ARBUSDT", "500")),
        Err(SignError::RunStopped)
    );
    let runs = Runs::new(bench.database.clone());
    let record = runs.get(&run).expect("reads");
    assert_eq!(record.status, RunStatus::Failed);
    let messages: Vec<String> = runs
        .events(&run)
        .expect("events")
        .into_iter()
        .map(|e| e.message)
        .collect();
    assert_eq!(
        messages,
        vec![
            "start; limit=1.23; actions=2; hours=1".to_owned(),
            "signed; exchange=binance".to_owned(),
            "order; symbol=ARBUSDT; status=filled".to_owned(),
            "failed; reason=stopped".to_owned()
        ]
    );
}

#[test]
fn every_order_done_ends_the_run_done() {
    let bench = Bench::new();
    let run = two_orders(&bench);
    bench
        .book
        .finish_orders(&bench.database, &run, OrderEnd::Done, bench.now());
    let record = Runs::new(bench.database.clone()).get(&run).expect("reads");
    assert_eq!(record.status, RunStatus::Done);
}

#[test]
fn a_permit_needs_orders_and_fees_within_the_ceiling() {
    let bench = Bench::new();
    let none = bench
        .book
        .approve_orders(&bench.database, Vec::new(), bench.now());
    assert_eq!(none, Err(RunError::NoOrders));
    let huge = vec![permitted("acc-1", sell("BTCUSDT", "100"), "6000")];
    let above = bench
        .book
        .approve_orders(&bench.database, huge, bench.now());
    assert_eq!(
        above,
        Err(RunError::Limit(crate::limits::LimitError::AboveCeiling))
    );
    // Unpriced orders cost nothing: the spend limit is the smallest one, a cent.
    let free = vec![permitted("acc-1", sell("XYZUSDT", "5"), "0")];
    let run = bench
        .book
        .approve_orders(&bench.database, free, bench.now())
        .expect("approves");
    let record = Runs::new(bench.database.clone()).get(&run).expect("reads");
    assert_eq!(record.max_actions, 1);
}
