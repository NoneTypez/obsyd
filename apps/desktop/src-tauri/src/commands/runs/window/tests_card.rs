//! The run card (RN04, ADR 0089): the detail of a run of a project against its limits, its log as catalog keys
//! and values, stop, «Retry failed» inside a run that goes on, the follow-ups under a new permit and the runs that
//! go on read from memory.

use super::card::{
    FollowUp, FollowUpWhich, ItemState, LogLevel, RunLogRequest, detail_with, follow_up_with,
    going_with, log_with, retry_with, stop_with,
};
use super::{RunControlError, RunState};
use crate::commands::runs::StartRunError;
use crate::runs::Word;
use crate::runs::testing::Bench;

const ONE: &str = "native-ethereum";
const TWO: &str = "native-zero-nonce-zero-tip";

fn fail_first(bench: &Bench, run: &str) {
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
}

fn root() -> std::path::PathBuf {
    std::env::temp_dir().join("obsyd-no-plugins")
}

#[test]
fn the_detail_reads_the_run_its_limits_and_its_targets() {
    let mut bench = Bench::new();
    let run = bench.approve(&bench.permit(&[ONE, TWO]));
    fail_first(&bench, &run);

    let detail = detail_with(&bench.database, &root(), &run).expect("reads");

    assert_eq!(detail.id, run);
    assert_eq!(detail.project, "Fictional project");
    assert_eq!(detail.plugin, None);
    assert_eq!(detail.status, RunState::Running);
    assert_eq!(detail.stop_reason, None);
    assert_eq!(
        (detail.limit.raw.as_str(), detail.limit.decimals),
        ("800", 0)
    );
    assert_eq!(detail.spent.raw, "0");
    assert_eq!((detail.actions.done, detail.actions.total), (0, Some(150)));
    assert_eq!(detail.steps, 1);
    assert_eq!(detail.targets.len(), 2);
    let first = &detail.targets[0];
    assert_eq!(first.status, ItemState::Failed);
    assert_eq!((first.steps_done, first.attempts), (0, 1));
    assert_eq!(first.error.as_deref(), Some("rpc"));
    assert!(first.name.starts_with("0x"));
    assert_eq!(detail.targets[1].status, ItemState::Queued);
}

#[test]
fn a_run_without_a_project_has_no_card() {
    let mut bench = Bench::new();
    let mut permit = bench.permit(&[ONE]);
    permit.project_id = None;
    let run = bench.approve(&permit);

    assert_eq!(
        detail_with(&bench.database, &root(), &run).err(),
        Some(RunControlError::UnknownRun)
    );
    assert_eq!(
        detail_with(&bench.database, &root(), "nope").err(),
        Some(RunControlError::UnknownRun)
    );
}

#[test]
fn the_log_gives_catalog_keys_their_values_and_the_target_name() {
    let mut bench = Bench::new();
    let run = bench.approve(&bench.permit(&[ONE]));
    fail_first(&bench, &run);
    let request = |before, after| RunLogRequest {
        run_id: run.clone(),
        before,
        after,
    };

    let page = log_with(&bench.database, &request(None, None)).expect("reads");

    let keys: Vec<&str> = page.lines.iter().map(|line| line.event.as_str()).collect();
    assert_eq!(keys, ["start", "itemStart", "failedItem"]);
    let start = &page.lines[0];
    assert_eq!(start.level, LogLevel::Info);
    assert_eq!(start.step, "run");
    let vars: Vec<(&str, &str)> = start
        .vars
        .iter()
        .map(|var| (var.name.as_str(), var.value.as_str()))
        .collect();
    assert_eq!(vars, [("limit", "800"), ("actions", "150"), ("hours", "6")]);
    assert_eq!(start.target, None);
    let failed = &page.lines[2];
    assert_eq!(failed.level, LogLevel::Error);
    assert!(
        failed
            .target
            .as_deref()
            .is_some_and(|name| name.starts_with("0x"))
    );
    assert!(!page.more);

    let newest = page.newest.expect("a newest line");
    let after = log_with(&bench.database, &request(None, Some(newest))).expect("reads");
    assert!(after.lines.is_empty());
}

#[test]
fn a_line_without_catalog_words_stays_out_of_the_card() {
    let mut bench = Bench::new();
    let run = bench.approve(&bench.permit(&[ONE]));
    let item = bench.book.items_of(&run)[0].id.clone();
    let (db, now) = (&bench.database, bench.now());
    bench
        .book
        .start_item(db, (&run, &item), &Word::of("claim"), now)
        .expect("starts");
    bench.book.stop_item(db, (&run, &item), now).expect("stops");

    let page = log_with(
        &bench.database,
        &RunLogRequest {
            run_id: run.clone(),
            before: None,
            after: None,
        },
    )
    .expect("reads");

    assert!(page.lines.iter().all(|line| line.event != "interrupted"));
}

#[test]
fn stop_ends_a_run_that_goes_on_and_refuses_an_ended_one() {
    let mut bench = Bench::new();
    let run = bench.approve(&bench.permit(&[ONE]));
    let (book, db, now) = (&bench.book, &bench.database, bench.now());

    stop_with(book, db, &run, now).expect("stops");
    assert_eq!(
        detail_with(db, &root(), &run).expect("reads").status,
        RunState::Stopped
    );
    assert_eq!(stop_with(book, db, &run, now), Err(RunControlError::Ended));
    assert_eq!(
        stop_with(book, db, "nope", now),
        Err(RunControlError::UnknownRun)
    );
}

#[test]
fn retry_inside_a_run_needs_a_runner_that_carries_it_out() {
    let mut bench = Bench::new();
    let run = bench.approve(&bench.permit(&[ONE, TWO]));
    fail_first(&bench, &run);
    let (book, db, now) = (&bench.book, &bench.database, bench.now());

    assert_eq!(
        retry_with(book, db, (&run, false), now),
        Err(RunControlError::UnknownRun)
    );
    assert_eq!(retry_with(book, db, (&run, true), now), Ok(1));
    assert_eq!(
        detail_with(db, &root(), &run).expect("reads").targets[0].status,
        ItemState::Queued
    );
}

fn ask(
    bench: &mut Bench,
    run: &str,
    which: FollowUpWhich,
    typed: u32,
) -> Result<String, StartRunError> {
    let ask = FollowUp {
        run_id: run.to_owned(),
        which,
        typed,
    };
    let (now, db) = (bench.now(), bench.database.clone());
    follow_up_with(&mut bench.vault, &bench.book, &db, &ask, now)
}

#[test]
fn a_follow_up_waits_for_the_end_and_the_typed_number() {
    let mut bench = Bench::new();
    let run = bench.approve(&bench.permit(&[ONE, TWO]));
    fail_first(&bench, &run);
    assert_eq!(
        ask(&mut bench, &run, FollowUpWhich::Failed, 1),
        Err(StartRunError::StillGoing)
    );
    assert!(bench.book.cancel(&bench.database, &run, bench.now()));

    assert_eq!(
        ask(&mut bench, &run, FollowUpWhich::Failed, 2),
        Err(StartRunError::WrongCount)
    );
}

#[test]
fn a_follow_up_runs_the_failed_or_the_rest_and_names_its_run() {
    let mut bench = Bench::new();
    let run = bench.approve(&bench.permit(&[ONE, TWO]));
    fail_first(&bench, &run);
    assert!(bench.book.cancel(&bench.database, &run, bench.now()));

    let retry = ask(&mut bench, &run, FollowUpWhich::Failed, 1).expect("starts the retry");
    let rest = ask(&mut bench, &run, FollowUpWhich::Rest, 1).expect("starts the rest");

    assert_ne!(retry, rest);
    let detail = detail_with(&bench.database, &root(), &retry).expect("reads");
    assert_eq!(detail.targets.len(), 1);
    assert_eq!(detail.retry_of.as_deref(), Some(run.as_str()));
}

#[test]
fn the_runs_that_go_on_come_from_memory() {
    let mut bench = Bench::new();
    let run = bench.approve(&bench.permit(&[ONE, TWO]));
    bench
        .book
        .pause(&bench.database, &run, bench.now())
        .expect("pauses");

    let going = going_with(&bench.book);

    assert_eq!(going.len(), 1);
    assert_eq!(going[0].id, run);
    assert_eq!(going[0].status, RunState::Paused);
    assert_eq!((going[0].targets.done, going[0].targets.total), (0, 2));
    assert_eq!(going[0].limit.raw, "800");
}
