//! Selling chosen assets (EX-11, E07): one order per asset and account, an account under the minimum left out,
//! the typed number of orders, a partial result, «Stop» and «Retry failed».

use super::math::text;
use super::testing::{Bench, Exchange, T0};
use super::*;
use crate::db::{RunStatus, Runs};

fn item(asset: &str, mode: SaleMode, quantity: Option<&str>) -> SaleItem {
    SaleItem {
        asset: asset.to_owned(),
        mode,
        quantity: quantity.map(str::to_owned),
    }
}

fn sale(items: Vec<SaleItem>) -> SaleRequest {
    SaleRequest {
        exchange: "binance".to_owned(),
        items,
    }
}

fn amount(raw: &str, decimals: u32) -> String {
    text(&(raw.to_owned(), decimals))
}

#[test]
fn a_preview_takes_from_every_account_and_skips_dust() {
    let bench = Bench::new();
    let node = bench.node();
    let request = sale(vec![
        item("ARB", SaleMode::All, None),
        item("OP", SaleMode::Part, Some("1000")),
        item("DUST", SaleMode::All, None),
    ]);
    let preview = preview_with(&bench.vault, &node, &request)
        .0
        .expect("previews");
    assert_eq!(
        preview.orders, 4,
        "ARB on two accounts, OP on two, DUST on none"
    );
    let arb = &preview.rows[0];
    assert_eq!((arb.asset.as_str(), arb.accounts), ("ARB", 2));
    assert_eq!(amount(&arb.quantity.raw, arb.quantity.decimals), "1500.5");
    assert_eq!(amount(&arb.proceeds.raw, arb.proceeds.decimals), "1230.41");
    assert_eq!(amount(&arb.price.raw, arb.price.decimals), "0.82");
    let op = &preview.rows[1];
    assert_eq!(
        amount(&op.quantity.raw, op.quantity.decimals),
        "1000",
        "3 from the main account, 997 from the sub"
    );
    assert_eq!(preview.skipped.len(), 1);
    assert_eq!(
        (preview.skipped[0].asset.as_str(), preview.skipped[0].reason),
        ("DUST", SkipReason::Min)
    );
    // (1230.41 − 1.23041) + (1950 − 1.95)
    assert_eq!(amount(&preview.net.raw, preview.net.decimals), "3177.22959");
}

#[test]
fn a_part_above_what_is_free_or_an_unknown_asset_is_refused() {
    let bench = Bench::new();
    let node = bench.node();
    let much = sale(vec![item("ARB", SaleMode::Part, Some("9999"))]);
    assert_eq!(
        preview_with(&bench.vault, &node, &much).0,
        Err(SpotError::NotEnough)
    );
    let unknown = sale(vec![item("XYZ", SaleMode::All, None)]);
    assert_eq!(
        preview_with(&bench.vault, &node, &unknown).0,
        Err(SpotError::UnknownAsset)
    );
    let htx = SaleRequest {
        exchange: "htx".to_owned(),
        items: vec![item("ARB", SaleMode::All, None)],
    };
    assert_eq!(
        preview_with(&bench.vault, &node, &htx).0,
        Err(SpotError::Unsupported)
    );
}

#[test]
fn the_typed_number_must_be_the_number_of_orders() {
    let bench = Bench::new();
    let node = bench.node();
    let gate = SaleGate::default();
    let request = sale(vec![item("ARB", SaleMode::All, None)]);
    let result = run_with(
        &bench.vault,
        &bench.book,
        &node,
        &gate,
        (&request, 1),
        &|| T0,
        &mut |_, _| (),
    )
    .0;
    assert_eq!(result, Err(SpotError::TypedMismatch));
    assert!(node.placed.lock().expect("placed").is_empty());
}

fn sell(
    bench: &Bench,
    node: &Exchange,
    gate: &SaleGate,
    request: &SaleRequest,
    typed: u32,
) -> SaleReport {
    run_with(
        &bench.vault,
        &bench.book,
        node,
        gate,
        (request, typed),
        &|| T0,
        &mut |_, _| (),
    )
    .0
    .expect("runs")
}

fn retry(
    bench: &Bench,
    node: &Exchange,
    gate: &SaleGate,
    typed: u32,
) -> Result<SaleReport, SpotError> {
    retry_with(
        &bench.vault,
        &bench.book,
        node,
        gate,
        typed,
        &|| T0,
        &mut |_, _| (),
    )
    .0
}

fn arb_and_tia() -> SaleRequest {
    sale(vec![
        item("ARB", SaleMode::All, None),
        item("TIA", SaleMode::All, None),
    ])
}

#[test]
fn a_failed_order_does_not_stop_the_others() {
    let bench = Bench::new();
    let mut node = bench.node();
    node.rejects.push("TIAUSDT");
    let gate = SaleGate::default();
    let mut seen = Vec::new();
    let mut progress = |asset: &str, status| seen.push((asset.to_owned(), status));
    let request = arb_and_tia();
    let report = run_with(
        &bench.vault,
        &bench.book,
        &node,
        &gate,
        (&request, 3),
        &|| T0,
        &mut progress,
    )
    .0
    .expect("runs");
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
    assert_eq!(seen.first(), Some(&("ARB".to_owned(), SaleStatus::Queued)));
    assert_eq!(seen.last(), Some(&("TIA".to_owned(), SaleStatus::Failed)));
    let run = node.placed.lock().expect("placed")[0].run.clone();
    let record = Runs::new(bench.database.clone()).get(&run).expect("run");
    assert_eq!(record.status, RunStatus::Failed);
}

#[test]
fn retry_sells_the_failed_orders_under_a_new_permit() {
    let bench = Bench::new();
    let mut node = bench.node();
    node.rejects.push("TIAUSDT");
    let gate = SaleGate::default();
    sell(&bench, &node, &gate, &arb_and_tia(), 3);
    let first = node.placed.lock().expect("placed")[0].run.clone();
    node.rejects.clear();
    assert_eq!(
        retry(&bench, &node, &gate, 2),
        Err(SpotError::TypedMismatch)
    );
    let again = retry(&bench, &node, &gate, 1).expect("retries");
    let rows: Vec<(&str, SaleStatus)> = again
        .rows
        .iter()
        .map(|r| (r.asset.as_str(), r.status))
        .collect();
    assert_eq!(rows, [("TIA", SaleStatus::Sold)]);
    let last = node
        .placed
        .lock()
        .expect("placed")
        .last()
        .expect("retry")
        .run
        .clone();
    assert_ne!(last, first, "a new permit");
    assert_eq!(
        retry(&bench, &node, &gate, 0),
        Err(SpotError::NothingToSell)
    );
}

#[test]
fn stop_ends_the_sale_before_its_next_order() {
    let bench = Bench::new();
    let node = bench.node();
    let gate = SaleGate::default();
    let request = sale(vec![
        item("ARB", SaleMode::All, None),
        item("OP", SaleMode::All, None),
    ]);
    let report = run_with(
        &bench.vault,
        &bench.book,
        &node,
        &gate,
        (&request, 4),
        &|| T0,
        &mut |asset, status| {
            if asset == "ARB" && status == SaleStatus::Sold {
                gate.stop();
            }
        },
    )
    .0
    .expect("runs");
    assert!(report.stopped);
    let statuses: Vec<SaleStatus> = report.rows.iter().map(|r| r.status).collect();
    assert_eq!(statuses, [SaleStatus::Sold, SaleStatus::Queued]);
    let placed = node.placed.lock().expect("placed");
    assert_eq!(placed.len(), 2, "the two ARB orders only");
    let record = Runs::new(bench.database.clone())
        .get(&placed[0].run)
        .expect("run");
    assert_eq!(record.status, RunStatus::Failed);
    assert!(!bench.book.is_active(&placed[0].run));
}
