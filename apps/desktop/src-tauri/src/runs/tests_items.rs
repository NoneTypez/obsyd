//! The items of a run (RN01b, ADR 0078): a target counts its attempts and finished steps, can only make the moves
//! of its status, keeps an error word of the list, and ends with its run as the reference draws it.

use super::testing::{Bench, NAMES, request};
use super::*;
use crate::db::{ItemStatus, RunItem, Runs};

fn step() -> Word {
    Word::of("claim")
}

fn item(bench: &Bench, run: &str, at: usize) -> RunItem {
    bench.book.items_of(run)[at].clone()
}

fn start(bench: &Bench, run: &str, at: usize) -> Result<(), RunError> {
    let id = item(bench, run, at).id;
    bench
        .book
        .start_item(&bench.database, (run, &id), &step(), bench.now())
}

fn finish(bench: &Bench, run: &str, at: usize, failure: Option<&str>) -> Result<(), RunError> {
    let id = item(bench, run, at).id;
    let reason = failure.map(|text| Word::parse(text).expect("a word"));
    bench.book.finish_item(
        &bench.database,
        (run, &id),
        (&step(), reason.as_ref()),
        bench.now(),
    )
}

#[test]
fn a_target_counts_its_attempts_steps_and_retries() {
    let mut bench = Bench::new();
    let run = bench.approve(&bench.permit(&NAMES[..1]));
    let id = item(&bench, &run, 0).id;
    let at = (run.as_str(), id.as_str());
    let (db, now, book) = (&bench.database, bench.now(), &bench.book);
    let (check, rpc) = (Word::of("check"), Word::of("rpc"));
    book.start_item(db, at, &check, now).expect("starts");
    book.step_done(db, at, &check, now).expect("done");
    book.start_item(db, at, &step(), now).expect("next step");
    book.retry_item(db, at, (&step(), &rpc), now)
        .expect("retries");
    book.step_done(db, at, &step(), now).expect("done");
    book.finish_item(db, at, (&step(), None), now)
        .expect("ends");
    let ended = item(&bench, &run, 0);
    let counts = (ended.status, ended.attempts, ended.steps_done);
    assert_eq!(
        (counts, ended.error.clone()),
        ((ItemStatus::Done, 3, 2), None)
    );
    let stored = Runs::new(db.clone()).items(&run).expect("items");
    assert_eq!(stored, vec![ended]);
    let about = Some(id);
    let expected: Vec<(&str, &str)> = vec![
        ("check", "itemStart"),
        ("check", "itemDone"),
        ("claim", "itemStart"),
        ("claim", "retry; n=3; err=rpc"),
        ("claim", "itemDone"),
    ];
    let lines = lines_after_start(&bench, &run);
    let expected: Vec<(String, String, Option<String>)> = expected
        .into_iter()
        .map(|(s, m)| (s.to_owned(), m.to_owned(), about.clone()))
        .collect();
    assert_eq!(lines, expected);
}

/// The step, message and item of every line after `start`.
fn lines_after_start(bench: &Bench, run: &str) -> Vec<(String, String, Option<String>)> {
    Runs::new(bench.database.clone())
        .events(run)
        .expect("events")
        .into_iter()
        .skip(1)
        .map(|e| (e.step, e.message, e.item))
        .collect()
}

#[test]
fn a_target_makes_only_the_moves_of_its_status() {
    let mut bench = Bench::new();
    let run = bench.approve(&bench.permit(&NAMES[..2]));
    assert_eq!(finish(&bench, &run, 0, None), Err(RunError::ItemState));
    let queued = item(&bench, &run, 0).id;
    let retry = bench.book.retry_item(
        &bench.database,
        (&run, &queued),
        (&step(), &Word::of("rpc")),
        bench.now(),
    );
    assert_eq!(retry, Err(RunError::ItemState));
    start(&bench, &run, 0).expect("starts");
    finish(&bench, &run, 0, None).expect("ends");
    assert_eq!(start(&bench, &run, 0), Err(RunError::ItemState));
    let unknown = bench.book.start_item(
        &bench.database,
        (&run, "00000000-0000-4000-8000-000000000099"),
        &step(),
        bench.now(),
    );
    assert_eq!(unknown, Err(RunError::UnknownItem));
}

#[test]
fn an_error_is_a_word_of_the_list_or_other() {
    let mut bench = Bench::new();
    let run = bench.approve(&bench.permit(&NAMES[..2]));
    for (at, word, kept) in [(0, "nonce", "nonce"), (1, "made_up_reason", "other")] {
        start(&bench, &run, at).expect("starts");
        finish(&bench, &run, at, Some(word)).expect("fails");
        let failed = item(&bench, &run, at);
        assert_eq!(
            (failed.status, failed.error.as_deref()),
            (ItemStatus::Failed, Some(kept))
        );
    }
    let last = Runs::new(bench.database.clone())
        .events(&run)
        .expect("events");
    let last = last.last().expect("a line");
    assert_eq!(
        (last.level.as_str(), last.message.as_str()),
        ("error", "failedItem; err=other")
    );
}

#[test]
fn a_stop_by_the_person_leaves_the_target_in_flight_to_its_executor() {
    let mut bench = Bench::new();
    let run = bench.approve(&bench.permit(&NAMES[..3]));
    start(&bench, &run, 0).expect("starts");
    bench.sign(&request(&bench, &run, NAMES[0])).expect("signs");
    assert!(bench.book.cancel(&bench.database, &run, bench.now()));
    let statuses: Vec<ItemStatus> = bench
        .book
        .items_of(&run)
        .iter()
        .map(|it| it.status)
        .collect();
    assert_eq!(
        statuses,
        vec![
            ItemStatus::Running,
            ItemStatus::Stopped,
            ItemStatus::Stopped
        ]
    );
    finish(&bench, &run, 0, None).expect("the step in flight ends");
    assert_eq!(item(&bench, &run, 0).status, ItemStatus::Done);
    assert_eq!(start(&bench, &run, 1), Err(RunError::Finished));
    let record = Runs::new(bench.database.clone())
        .get(&run)
        .expect("the run");
    assert_eq!(record.status, crate::db::RunStatus::Stopped);
}

#[test]
fn the_end_of_a_run_fails_a_signed_target_in_flight_and_stops_the_rest() {
    let mut bench = Bench::new();
    let run = bench.approve(&bench.permit(&NAMES[..3]));
    start(&bench, &run, 0).expect("starts");
    bench.sign(&request(&bench, &run, NAMES[0])).expect("signs");
    start(&bench, &run, 1).expect("starts");
    assert!(bench.book.complete(&bench.database, &run, bench.now()));
    let ended: Vec<(ItemStatus, Option<String>)> = Runs::new(bench.database.clone())
        .items(&run)
        .expect("items")
        .into_iter()
        .map(|it| (it.status, it.error))
        .collect();
    assert_eq!(
        ended,
        vec![
            (ItemStatus::Failed, Some("stopped".to_owned())),
            (ItemStatus::Stopped, None),
            (ItemStatus::Stopped, None),
        ]
    );
    let runs = Runs::new(bench.database.clone());
    assert_eq!(
        runs.get(&run).expect("run").status,
        crate::db::RunStatus::DoneErrors
    );
    let last = runs.events(&run).expect("events");
    assert_eq!(
        last.last().map(|e| e.message.as_str()),
        Some("doneErrors; n=1")
    );
}
