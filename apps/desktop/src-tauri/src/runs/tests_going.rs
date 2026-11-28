//! The run card (RN04, ADR 0089): the runs that go on are read from the book's memory (the rail and the auto-lock
//! screen read them while the database is closed), failed targets of a run that goes on go back to its queue
//! under the same permit, and the window hears every new line of a run's log.

use std::sync::{Arc, Mutex};

use super::testing::Bench;
use super::*;
use crate::db::ItemStatus;

const ONE: &str = "native-ethereum";
const TWO: &str = "native-zero-nonce-zero-tip";

fn fail_first(bench: &Bench, run: &str) -> String {
    let item = bench.book.items_of(run)[0].id.clone();
    let (db, now) = (&bench.database, bench.now());
    let step = Word::of("claim");
    bench
        .book
        .start_item(db, (run, &item), &step, now)
        .expect("starts");
    bench
        .book
        .finish_item(db, (run, &item), (&step, Some(&Word::of("rpc"))), now)
        .expect("fails");
    item
}

#[test]
fn a_run_of_a_project_is_listed_with_its_names_tally_and_limits() {
    let mut bench = Bench::new();
    let run = bench.approve(&bench.permit(&[ONE, TWO]));

    let going = bench.book.going_runs();

    assert_eq!(going.len(), 1);
    let first = &going[0];
    assert_eq!(first.id, run);
    assert_eq!(first.project, "Fictional project");
    assert_eq!(first.plugin, None);
    assert!(!first.paused);
    assert_eq!(first.spent.to_text(), "0");
    assert_eq!(first.max_usd.to_text(), "800");
    assert_eq!((first.actions, first.max_actions), (0, 150));
    assert_eq!(first.targets, (0, 2));
    assert!(first.deadline_ms > bench.now());
}

#[test]
fn a_paused_run_says_so_and_an_ended_one_is_gone() {
    let mut bench = Bench::new();
    let run = bench.approve(&bench.permit(&[ONE]));
    let (db, now) = (bench.database.clone(), bench.now());
    bench.book.pause(&db, &run, now).expect("pauses");
    assert!(bench.book.going_runs()[0].paused);

    assert!(bench.book.cancel(&db, &run, now));
    assert!(bench.book.going_runs().is_empty());
}

#[test]
fn a_run_without_a_project_is_not_listed() {
    let mut bench = Bench::new();
    let mut permit = bench.permit(&[ONE]);
    permit.project_id = None;
    bench.approve(&permit);

    assert!(bench.book.going_runs().is_empty());
}

#[test]
fn failed_targets_go_back_to_the_queue_of_the_same_run() {
    let mut bench = Bench::new();
    let run = bench.approve(&bench.permit(&[ONE, TWO]));
    let item = fail_first(&bench, &run);

    let again = bench
        .book
        .requeue_failed(&bench.database, &run, bench.now())
        .expect("requeues");

    assert_eq!(again, 1);
    let items = bench.book.items_of(&run);
    let back = items.iter().find(|it| it.id == item).expect("the item");
    assert_eq!(back.status, ItemStatus::Queued);
    assert_eq!(back.error, None);
    assert_eq!(back.attempts, 1);
    let lines = crate::db::Runs::new(bench.database.clone())
        .events(&run)
        .expect("reads");
    let retry = lines.last().expect("a line");
    assert_eq!(retry.message, "retry; n=2; err=rpc");
    assert_eq!(retry.item.as_deref(), Some(item.as_str()));
}

#[test]
fn a_run_with_nothing_failed_requeues_nothing() {
    let mut bench = Bench::new();
    let run = bench.approve(&bench.permit(&[ONE]));

    let again = bench
        .book
        .requeue_failed(&bench.database, &run, bench.now());

    assert_eq!(again, Ok(0));
}

#[test]
fn an_ended_run_requeues_nothing() {
    let mut bench = Bench::new();
    let run = bench.approve(&bench.permit(&[ONE, TWO]));
    fail_first(&bench, &run);
    assert!(bench.book.cancel(&bench.database, &run, bench.now()));

    let again = bench
        .book
        .requeue_failed(&bench.database, &run, bench.now());

    assert_eq!(again, Err(RunError::Finished));
}

#[test]
fn every_new_line_of_a_run_is_heard() {
    let mut bench = Bench::new();
    let heard = Arc::new(Mutex::new(Vec::new()));
    let sink = Arc::clone(&heard);
    bench
        .book
        .on_log(move |run| sink.lock().expect("the list").push(run.to_owned()));

    let run = bench.approve(&bench.permit(&[ONE]));
    let (db, now) = (bench.database.clone(), bench.now());
    bench.book.pause(&db, &run, now).expect("pauses");
    assert!(bench.book.cancel(&db, &run, now));

    let heard = heard.lock().expect("the list");
    // start, pause, userStop.
    assert_eq!(heard.len(), 3);
    assert!(heard.iter().all(|id| *id == run));
}
