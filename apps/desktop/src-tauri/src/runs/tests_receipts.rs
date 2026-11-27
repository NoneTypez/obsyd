//! The fee a receipt says a transaction paid (W07b, ADR 0079): it counts in place of the worst case counted at the
//! signature, at the same price, exactly, in a run that goes on or has ended; once per signature; a receipt outside
//! what the signed transaction could pay changes nothing; a batch keeps the amount it sent.

use super::testing::{Bench, RECIPIENT, request};
use super::tests_transfers::{approve, eth};
use super::*;
use crate::db::{ItemStatus, Runs};
use crate::limits::LimitInput;

const GWEI: u64 = 1_000_000_000;

/// What the Ethereum vector (21 000 gas at most 30 gwei) paid at `price_gwei`.
fn paid(gas_used: u64, price_gwei: u64) -> GasPaid {
    GasPaid {
        gas_used: gas_used.to_string(),
        effective_gas_price: (price_gwei * GWEI).to_string(),
        l1_fee: None,
    }
}

fn spent(bench: &Bench, run: &str) -> String {
    let record = Runs::new(bench.database.clone()).get(run).expect("reads");
    let (raw, decimals) = record.spent_usd;
    crate::db::decimal::format_decimal(&raw, decimals).expect("digits")
}

fn lines(bench: &Bench, run: &str) -> Vec<String> {
    Runs::new(bench.database.clone())
        .events(run)
        .expect("events")
        .into_iter()
        .map(|event| event.message)
        .collect()
}

fn settle(bench: &Bench, run: &str, went: bool, receipt: &GasPaid) {
    let wallet = bench.wallet("native-ethereum");
    let step = Word::of("transfer");
    bench.book.op_settled(
        &bench.database,
        (run, &wallet),
        (&step, went),
        Some(receipt),
        bench.now(),
    );
}

fn signed_run(bench: &mut Bench, limits: LimitInput) -> String {
    let permit = Permit {
        plugin: None,
        limits,
        ..bench.permit(&["native-ethereum"])
    };
    let run = bench.approve(&permit);
    bench
        .sign(&request(bench, &run, "native-ethereum"))
        .expect("signs");
    run
}

#[test]
fn a_receipt_counts_the_fee_paid_in_place_of_the_worst_case_in_a_run_that_goes_on() {
    let mut bench = Bench::new();
    let run = signed_run(&mut bench, LimitInput::defaults());
    assert_eq!(spent(&bench, &run), "1.89", "21 000 × 30 gwei at $3 000");
    settle(&bench, &run, true, &paid(21_000, 12));
    // 21 000 × 12 gwei = 0.000252 ETH at the $3 000 the signature counted.
    assert_eq!(spent(&bench, &run), "0.756");
    let tally = bench.book.tally(&run).expect("goes on");
    assert_eq!(tally.spent().to_text(), "0.756");
    assert_eq!(tally.actions(), 1, "the action stays counted");
    let hash = bench
        .book
        .signed_hash(&run, &bench.wallet("native-ethereum"))
        .expect("signed");
    let line = format!("confirmed; hash={hash}; fee=0.756");
    assert!(
        lines(&bench, &run).contains(&line),
        "{:?}",
        lines(&bench, &run)
    );
}

#[test]
fn a_receipt_settles_a_run_that_has_ended_and_only_once() {
    let mut bench = Bench::new();
    let one = LimitInput {
        max_actions: Some(1),
        hours: Some(1),
        ..LimitInput::defaults()
    };
    let run = signed_run(&mut bench, one);
    let hash = "0x00".to_owned();
    let now = bench.now();
    bench
        .book
        .finish(&bench.database, &run, RunOutcome::Sent { hash }, now);
    settle(&bench, &run, true, &paid(21_000, 12));
    assert_eq!(spent(&bench, &run), "0.756");
    settle(&bench, &run, true, &paid(21_000, 1));
    assert_eq!(
        spent(&bench, &run),
        "0.756",
        "a second receipt counts nothing"
    );
    let confirmed = lines(&bench, &run)
        .iter()
        .filter(|line| line.starts_with("confirmed"))
        .count();
    assert_eq!(confirmed, 1);
}

#[test]
fn a_receipt_the_signed_transaction_could_not_pay_changes_nothing() {
    let mut bench = Bench::new();
    let run = signed_run(&mut bench, LimitInput::defaults());
    for wrong in [paid(21_001, 12), paid(20_999, 12), paid(21_000, 31)] {
        settle(&bench, &run, true, &wrong);
        assert_eq!(spent(&bench, &run), "1.89", "{wrong:?}");
    }
    let confirmed: Vec<String> = lines(&bench, &run)
        .into_iter()
        .filter(|line| line.starts_with("confirmed"))
        .collect();
    assert!(
        confirmed.iter().all(|line| !line.contains("fee=")),
        "{confirmed:?}"
    );
}

#[test]
fn an_l1_data_fee_counts_too_even_above_the_worst_case() {
    let mut bench = Bench::new();
    let run = signed_run(&mut bench, LimitInput::defaults());
    let receipt = GasPaid {
        l1_fee: Some("1000000000000000".to_owned()),
        ..paid(21_000, 30)
    };
    settle(&bench, &run, true, &receipt);
    // 0.00063 ETH of gas + 0.001 ETH for the L1 data, at $3 000.
    assert_eq!(spent(&bench, &run), "4.89");
}

#[test]
fn a_reverted_transaction_pays_its_fee_and_fails_its_target() {
    let mut bench = Bench::new();
    let run = signed_run(&mut bench, LimitInput::defaults());
    let item = bench.book.items_of(&run)[0].id.clone();
    let step = Word::of("transfer");
    let now = bench.now();
    bench
        .book
        .start_item(&bench.database, (&run, &item), &step, now)
        .expect("starts");
    bench
        .book
        .finish_item(&bench.database, (&run, &item), (&step, None), now)
        .expect("done");
    settle(&bench, &run, false, &paid(21_000, 12));
    assert_eq!(spent(&bench, &run), "0.756");
    let target = &bench.book.items_of(&run)[0];
    assert_eq!(target.status, ItemStatus::Failed);
    assert_eq!(target.error.as_deref(), Some("reverted"));
    assert!(
        lines(&bench, &run)
            .iter()
            .any(|l| l.starts_with("reverted") && l.ends_with("fee=0.756"))
    );
}

#[test]
fn a_batch_keeps_the_amount_it_sent_and_settles_only_the_gas() {
    let mut bench = Bench::new();
    let transfers = vec![eth(&bench, "native-ethereum", RECIPIENT)];
    let run = approve(&mut bench, transfers, "5000");
    bench
        .sign(&request(&bench, &run, "native-ethereum"))
        .expect("signs");
    assert_eq!(spent(&bench, &run), "31.89");
    settle(&bench, &run, true, &paid(21_000, 12));
    assert_eq!(
        spent(&bench, &run),
        "30.756",
        "$30 sent + $0.756 of gas paid"
    );
}
