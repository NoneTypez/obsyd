//! A run of one action (W07, ADR 0052, Q65 A): a single transfer has no project, its only action stops it at once,
//! and the core ends it as `done` with the hash or as `failed` with a reason word; a finished run signs nothing.

use super::testing::{Bench, request};
use super::*;
use crate::db::{RunStatus, Runs};
use crate::limits::LimitInput;

const HASH: &str = "0x9c4e000000000000000000000000000000000000000000000000000000071ab";

fn one_off(bench: &Bench, name: &str) -> Permit {
    Permit {
        project_id: None,
        limits: LimitInput {
            max_actions: Some(1),
            hours: Some(1),
            ..LimitInput::defaults()
        },
        ..bench.permit(&[name])
    }
}

#[test]
fn a_run_without_a_project_signs_its_one_action_and_ends_done_with_the_hash() {
    let mut bench = Bench::new();
    let id = bench.approve(&one_off(&bench, "native-ethereum"));
    bench
        .sign(&request(&bench, &id, "native-ethereum"))
        .expect("signs");
    assert!(!bench.book.is_active(&id), "the one action stops the run");
    let now = bench.now();
    bench.book.finish(
        &bench.database,
        &id,
        RunOutcome::Sent {
            hash: HASH.to_owned(),
        },
        now,
    );
    let record = Runs::new(bench.database.clone()).get(&id).expect("reads");
    assert_eq!(record.status, RunStatus::Done);
    assert_eq!(record.actions_done, 1);
    assert!(record.finished_at.is_some());
    let events = Runs::new(bench.database.clone())
        .events(&id)
        .expect("reads");
    let last = events.last().expect("an event");
    assert_eq!(
        (last.level.as_str(), last.step.as_str()),
        ("info", "transfer")
    );
    assert_eq!(last.message, format!("sent; hash={HASH}"));
}

#[test]
fn a_run_that_failed_before_its_signature_drops_its_keys_and_ends_failed() {
    let mut bench = Bench::new();
    let id = bench.approve(&one_off(&bench, "native-ethereum"));
    let now = bench.now();
    bench.book.finish(
        &bench.database,
        &id,
        RunOutcome::Failed { reason: "network" },
        now,
    );
    assert!(!bench.book.is_active(&id), "the keys are gone");
    let record = Runs::new(bench.database.clone()).get(&id).expect("reads");
    assert_eq!(record.status, RunStatus::Failed);
    let events = Runs::new(bench.database.clone())
        .events(&id)
        .expect("reads");
    let last = events.last().expect("an event");
    assert_eq!(
        (last.level.as_str(), last.message.as_str()),
        ("error", "failed; reason=network")
    );
    let late = bench.sign(&request(&bench, &id, "native-ethereum"));
    assert_eq!(late, Err(RunError::Finished));
    assert_eq!(
        Runs::new(bench.database.clone())
            .get(&id)
            .expect("reads")
            .actions_done,
        0
    );
}

#[test]
fn finishing_an_unknown_run_writes_nothing() {
    let bench = Bench::new();
    let now = bench.now();
    bench.book.finish(
        &bench.database,
        "00000000-0000-4000-8000-000000000099",
        RunOutcome::Failed { reason: "network" },
        now,
    );
    assert_eq!(
        crate::db::test_support::count_rows(&bench.database, "run_events"),
        0
    );
}
