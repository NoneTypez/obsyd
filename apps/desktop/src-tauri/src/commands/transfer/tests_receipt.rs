//! The receipt of a single transfer and a silent `evm.send` (W07b, ADR 0079), with the stand-in sidecar of
//! `tests_send`: an answered transfer settles its fee from the receipt; a transfer the core signed whose sending
//! went silent is looked up by the core's hash and is never written failed while the network may still take it.

use std::cell::RefCell;
use std::time::Duration;

use super::receipt::Receipt;
use super::tests::{request, setup};
use super::tests_send::{NOW, SigningNode, database, node};
use super::watch::{Watch, watch_with};
use super::{TransferError, send_watched};
use crate::db::{Database, RunStatus, Runs};
use crate::runs::{GasPaid, RunBook};

/// 21 000 gas at 15 gwei (the stand-in signs 65 000 gas at most 20 gwei).
fn mined(went: bool) -> Receipt {
    let paid = GasPaid {
        gas_used: "21000".to_owned(),
        effective_gas_price: "15000000000".to_owned(),
        l1_fee: None,
    };
    Receipt::Mined { went, paid }
}

const PENDING: Receipt = Receipt::Pending { nonce: Some(0) };
const QUICK: (u32, Duration) = (3, Duration::ZERO);

fn run_of(node: &SigningNode<'_>, database: &Database) -> (RunStatus, String, Vec<String>) {
    let id = node.runs.borrow()[0].run_id.clone();
    let runs = Runs::new(database.clone());
    let record = runs.get(&id).expect("the run");
    let (raw, decimals) = record.spent_usd;
    let spent = crate::db::decimal::format_decimal(&raw, decimals).expect("digits");
    let lines = runs.events(&id).expect("events");
    (
        record.status,
        spent,
        lines.into_iter().map(|e| e.message).collect(),
    )
}

/// Sends with `node` and keeps what the core asked to watch.
fn send(
    fixture: &crate::commands::test_fixture::Fixture,
    book: &RunBook,
    node: &SigningNode<'_>,
    wallet: &str,
) -> (Result<String, TransferError>, Vec<Watch>) {
    let watches = RefCell::new(Vec::new());
    let request = request(wallet, "ETH", "0.40");
    let after = |watch: Watch| watches.borrow_mut().push(watch);
    let result = send_watched(fixture, book, node, &request, NOW, &after).0;
    (result.map(|sent| sent.hash), watches.into_inner())
}

#[test]
fn an_answered_transfer_is_done_at_once_and_its_receipt_settles_the_fee_paid() {
    let (fixture, wallet) = setup();
    let database = database(&fixture);
    let book = RunBook::default();
    let node = node(&book, &database);
    let (sent, watches) = send(&fixture, &book, &node, &wallet);
    let hash = sent.expect("sent");
    assert_eq!(run_of(&node, &database).0, RunStatus::Done);
    assert_eq!(
        run_of(&node, &database).1,
        "3.900156",
        "65 000 × 20 gwei at $3 000.12"
    );
    node.receipts.borrow_mut().extend([PENDING, mined(true)]);
    watch_with(&book, &database, &node, &watches[0], QUICK, NOW);
    let (status, spent, lines) = run_of(&node, &database);
    assert_eq!((status, spent.as_str()), (RunStatus::Done, "0.9450378"));
    assert_eq!(
        lines.last(),
        Some(&format!("confirmed; hash={hash}; fee=0.9450378"))
    );
}

#[test]
fn a_reverted_transfer_pays_its_fee_and_its_run_fails() {
    let (fixture, wallet) = setup();
    let database = database(&fixture);
    let book = RunBook::default();
    let node = node(&book, &database);
    let (_, watches) = send(&fixture, &book, &node, &wallet);
    node.receipts.borrow_mut().push_back(mined(false));
    watch_with(&book, &database, &node, &watches[0], QUICK, NOW);
    let (status, spent, lines) = run_of(&node, &database);
    assert_eq!((status, spent.as_str()), (RunStatus::Failed, "0.9450378"));
    assert!(
        lines
            .last()
            .is_some_and(|line| line.starts_with("reverted; hash="))
    );
}

#[test]
fn a_silent_send_the_network_took_is_done_with_the_core_s_hash() {
    let (fixture, wallet) = setup();
    let database = database(&fixture);
    let book = RunBook::default();
    let lost = SigningNode {
        lost: true,
        ..node(&book, &database)
    };
    lost.receipts.borrow_mut().push_back(mined(true));
    let (sent, watches) = send(&fixture, &book, &lost, &wallet);
    let run = lost.runs.borrow()[0].clone();
    let hash = book
        .signed_hash(&run.run_id, &run.wallet_id)
        .expect("signed");
    assert_eq!(sent, Ok(hash.clone()), "the window shows the transfer sent");
    assert!(watches.is_empty(), "nothing is left to watch");
    let (status, spent, lines) = run_of(&lost, &database);
    assert_eq!((status, spent.as_str()), (RunStatus::Done, "0.9450378"));
    assert!(lines.contains(&format!("sent; hash={hash}")), "{lines:?}");
    assert!(
        !lines.iter().any(|line| line.starts_with("failed")),
        "{lines:?}"
    );
}

#[test]
fn a_silent_send_the_network_may_still_take_stays_running_until_its_receipt() {
    let (fixture, wallet) = setup();
    let database = database(&fixture);
    let book = RunBook::default();
    let lost = SigningNode {
        lost: true,
        ..node(&book, &database)
    };
    lost.receipts.borrow_mut().push_back(PENDING);
    let (sent, watches) = send(&fixture, &book, &lost, &wallet);
    assert_eq!(sent, Err(TransferError::NetworkUnavailable));
    assert_eq!(run_of(&lost, &database).0, RunStatus::Running, "not failed");
    let recovered = book.recover(&database, NOW());
    assert_eq!(
        recovered, 0,
        "an unlock does not call it interrupted while it is watched"
    );
    lost.receipts.borrow_mut().extend([PENDING, PENDING]);
    watch_with(&book, &database, &lost, &watches[0], QUICK, NOW);
    assert_eq!(
        run_of(&lost, &database).0,
        RunStatus::Running,
        "a silent node changes nothing"
    );
    lost.receipts.borrow_mut().push_back(mined(true));
    watch_with(&book, &database, &lost, &watches[0], QUICK, NOW);
    let (status, spent, _) = run_of(&lost, &database);
    assert_eq!((status, spent.as_str()), (RunStatus::Done, "0.9450378"));
}

#[test]
fn a_silent_send_another_transaction_replaced_fails_as_dropped() {
    let (fixture, wallet) = setup();
    let database = database(&fixture);
    let book = RunBook::default();
    let lost = SigningNode {
        lost: true,
        ..node(&book, &database)
    };
    let replaced = Receipt::Pending { nonce: Some(1) };
    // The chain mined nonce 0 without this hash; asked again, still no receipt.
    lost.receipts
        .borrow_mut()
        .extend([replaced.clone(), replaced]);
    let (sent, _) = send(&fixture, &book, &lost, &wallet);
    assert_eq!(sent, Err(TransferError::NetworkUnavailable));
    let (status, _, lines) = run_of(&lost, &database);
    assert_eq!(status, RunStatus::Failed);
    assert!(
        lines
            .last()
            .is_some_and(|line| line.starts_with("failed; reason=dropped")),
        "{lines:?}"
    );
}

#[test]
fn a_replaced_nonce_with_a_receipt_asked_again_is_no_drop() {
    let (fixture, wallet) = setup();
    let database = database(&fixture);
    let book = RunBook::default();
    let lost = SigningNode {
        lost: true,
        ..node(&book, &database)
    };
    // Mined between the receipt and the nonce the sidecar read.
    lost.receipts
        .borrow_mut()
        .extend([Receipt::Pending { nonce: Some(1) }, mined(true)]);
    let (sent, _) = send(&fixture, &book, &lost, &wallet);
    assert!(sent.is_ok());
    assert_eq!(run_of(&lost, &database).0, RunStatus::Done);
}
