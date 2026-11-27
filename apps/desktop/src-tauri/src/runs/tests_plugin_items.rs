//! The targets of a plugin's run (PL02, ADR 0082): a reported step is a line of its target in flight, and a target
//! a pause interrupted goes back to the queue unless it was given a signature.

use super::testing::{Bench, NAMES, request};
use super::*;
use crate::db::{ItemStatus, Runs};

fn started(bench: &mut Bench) -> (String, String) {
    let run = bench.approve(&bench.permit(&NAMES[..1]));
    let id = bench.book.items_of(&run)[0].id.clone();
    bench
        .book
        .start_item(
            &bench.database,
            (&run, &id),
            &Word::of("check"),
            bench.now(),
        )
        .expect("starts");
    (run, id)
}

fn lines(bench: &Bench, run: &str) -> Vec<(String, String)> {
    Runs::new(bench.database.clone())
        .events(run)
        .expect("reads")
        .into_iter()
        .map(|event| (event.step, event.message))
        .collect()
}

#[test]
fn each_reported_step_is_a_line_and_only_a_done_one_counts() {
    let mut bench = Bench::new();
    let (run, id) = started(&mut bench);
    let at = (run.as_str(), id.as_str());
    let (db, now, book) = (&bench.database, bench.now(), &bench.book);
    let (check, claim) = (Word::of("check"), Word::of("claim"));
    book.plugin_step(db, at, (&check, StepResult::Ok), now)
        .expect("ok");
    book.plugin_step(db, at, (&claim, StepResult::Failed), now)
        .expect("failed");
    book.plugin_step(db, at, (&claim, StepResult::Skipped), now)
        .expect("skipped");
    assert_eq!(book.items_of(&run)[0].steps_done, 1);
    let written = lines(&bench, &run);
    let tail: Vec<(&str, &str)> = written
        .iter()
        .rev()
        .take(3)
        .rev()
        .map(|(step, message)| (step.as_str(), message.as_str()))
        .collect();
    assert_eq!(
        tail,
        [
            ("check", "itemDone"),
            ("claim", "step_failed"),
            ("claim", "step_skipped")
        ]
    );
}

#[test]
fn a_step_of_a_target_that_is_not_in_flight_is_refused() {
    let mut bench = Bench::new();
    let run = bench.approve(&bench.permit(&NAMES[..1]));
    let id = bench.book.items_of(&run)[0].id.clone();
    let step = (&Word::of("check"), StepResult::Skipped);
    let refused = bench
        .book
        .plugin_step(&bench.database, (&run, &id), step, bench.now());
    assert_eq!(refused, Err(RunError::ItemState));
    let unknown = bench
        .book
        .plugin_step(&bench.database, (&run, "nothing"), step, bench.now());
    assert_eq!(unknown, Err(RunError::UnknownItem));
}

#[test]
fn a_paused_target_goes_back_to_the_queue_unless_it_was_given_a_signature() {
    let mut bench = Bench::new();
    let (run, id) = started(&mut bench);
    let (db, now) = (&bench.database, bench.now());
    bench
        .book
        .requeue_item(db, (&run, &id), now)
        .expect("requeues");
    let back = &bench.book.items_of(&run)[0];
    assert_eq!((back.status, back.attempts), (ItemStatus::Queued, 1));
    bench
        .book
        .start_item(db, (&run, &id), &Word::of("check"), now)
        .expect("starts again");
    bench.sign(&request(&bench, &run, NAMES[0])).expect("signs");
    bench
        .book
        .requeue_item(db, (&run, &id), now)
        .expect("ends it");
    let failed = &bench.book.items_of(&run)[0];
    assert_eq!(
        (failed.status, failed.error.as_deref()),
        (ItemStatus::Failed, Some("stopped"))
    );
    assert_eq!(
        bench.book.requeue_item(db, (&run, &id), now),
        Err(RunError::ItemState)
    );
}

#[test]
fn a_target_in_flight_when_the_run_stopped_did_not_start_unless_it_was_given_a_signature() {
    let mut bench = Bench::new();
    let (run, id) = started(&mut bench);
    let (db, now) = (&bench.database, bench.now());
    bench.book.stop_item(db, (&run, &id), now).expect("stops");
    assert_eq!(bench.book.items_of(&run)[0].status, ItemStatus::Stopped);
    assert_eq!(
        bench.book.stop_item(db, (&run, &id), now),
        Err(RunError::ItemState)
    );
}
