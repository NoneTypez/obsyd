//! Pause, resume, the end of a run and a crash of its plugin (RN01b, ADR 0020, 0078): a paused run signs nothing
//! and starts no target until it resumes, its deadline still runs; a run through its targets ends done or done
//! with errors; a crash ends it failed.

use super::handler::code;
use super::testing::{Bench, request};
use super::*;
use crate::db::{ItemStatus, RunStatus, Runs};
use crate::sidecar::rpc::ErrorCode;

const NAME: &str = "native-ethereum";

fn status(bench: &Bench, run: &str) -> RunStatus {
    Runs::new(bench.database.clone())
        .get(run)
        .expect("the run")
        .status
}

fn messages(bench: &Bench, run: &str) -> Vec<String> {
    let events = Runs::new(bench.database.clone())
        .events(run)
        .expect("events");
    events.into_iter().map(|e| e.message).collect()
}

#[test]
fn a_paused_run_signs_nothing_and_starts_no_target_until_it_resumes() {
    let mut bench = Bench::new();
    let run = bench.approve(&bench.permit(&[NAME]));
    let (db, now) = (bench.database.clone(), bench.now());
    bench.book.pause(&db, &run, now).expect("pauses");
    assert_eq!(status(&bench, &run), RunStatus::Paused);
    assert!(bench.book.is_paused(&run));
    let refused = bench.sign(&request(&bench, &run, NAME));
    assert_eq!(refused, Err(RunError::Paused));
    assert_eq!(code(RunError::Paused), ErrorCode::RunPaused);
    let item = bench.book.items_of(&run)[0].id.clone();
    let start = bench
        .book
        .start_item(&db, (&run, &item), &Word::of("claim"), now);
    assert_eq!(start, Err(RunError::Paused));
    assert_eq!(bench.book.pause(&db, &run, now), Err(RunError::Paused));
    bench.book.resume(&db, &run, now).expect("resumes");
    assert_eq!(status(&bench, &run), RunStatus::Running);
    bench
        .sign(&request(&bench, &run, NAME))
        .expect("signs again");
    let lines = messages(&bench, &run);
    assert!(lines.contains(&"pause".to_owned()) && lines.contains(&"resume".to_owned()));
    assert!(lines.contains(&"refused; reason=paused".to_owned()));
}

#[test]
fn a_paused_run_still_stops_at_its_deadline() {
    let mut bench = Bench::new();
    let run = bench.approve(&bench.permit(&[NAME]));
    bench
        .book
        .pause(&bench.database, &run, bench.now())
        .expect("pauses");
    bench.clock.advance_ms(6 * 3_600_000 + 1);
    let resumed = bench.book.resume(&bench.database, &run, bench.now());
    assert_eq!(
        resumed,
        Err(RunError::Stopped(crate::limits::LimitHit::Deadline))
    );
    assert_eq!(status(&bench, &run), RunStatus::Limit);
    assert!(!bench.book.is_paused(&run));
}

#[test]
fn only_a_run_that_goes_on_can_pause() {
    let mut bench = Bench::new();
    let unknown = bench.book.pause(&bench.database, "nope", bench.now());
    assert_eq!(unknown, Err(RunError::UnknownRun));
    let run = bench.approve(&bench.permit(&[NAME]));
    assert!(bench.book.complete(&bench.database, &run, bench.now()));
    let ended = bench.book.pause(&bench.database, &run, bench.now());
    assert_eq!(ended, Err(RunError::Finished));
    let resumed = bench.book.resume(&bench.database, &run, bench.now());
    assert_eq!(resumed, Err(RunError::ItemState));
}

#[test]
fn a_run_through_its_targets_is_done_and_a_crash_fails_it() {
    let mut bench = Bench::new();
    let done = bench.approve(&bench.permit(&[NAME]));
    let item = bench.book.items_of(&done)[0].id.clone();
    let (db, now, step) = (bench.database.clone(), bench.now(), Word::of("claim"));
    bench
        .book
        .start_item(&db, (&done, &item), &step, now)
        .expect("starts");
    bench
        .book
        .finish_item(&db, (&done, &item), (&step, None), now)
        .expect("ends");
    assert!(bench.book.complete(&db, &done, now));
    assert_eq!(status(&bench, &done), RunStatus::Done);
    assert_eq!(
        messages(&bench, &done).last().map(String::as_str),
        Some("done")
    );
    let crashed = bench.approve(&bench.permit(&[NAME]));
    assert!(bench.book.crash(&db, &crashed, &Word::of("claim"), now));
    assert_eq!(status(&bench, &crashed), RunStatus::Failed);
    assert!(!bench.book.is_active(&crashed), "its keys are gone");
    assert_eq!(bench.book.items_of(&crashed)[0].status, ItemStatus::Stopped);
    let last = Runs::new(db).events(&crashed).expect("events");
    let last = last.last().expect("a line");
    assert_eq!(
        (last.level.as_str(), last.message.as_str()),
        ("error", "crash; plugin=claim")
    );
}
