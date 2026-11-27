//! Criterion 2 of RN01a: reaching any limit stops the run and writes the reason ([[0006]] p. 3); the run's keys
//! go with it. Criterion 4: two to three runs go at the same time and are counted apart.

use std::thread;

use super::testing::{Bench, request};
use super::*;
use crate::db::{RunStatus, Runs};
use crate::limits::{LimitHit, LimitInput};

fn run_with(bench: &mut Bench, max_usd: &str, actions: u32, hours: u32) -> String {
    let limits = LimitInput {
        max_usd: Some(max_usd.to_owned()),
        max_actions: Some(actions),
        hours: Some(hours),
    };
    let permit = Permit {
        plugin: None,
        limits,
        ..bench.permit(&["native-ethereum", "token-transfer-arbitrum"])
    };
    bench.approve(&permit)
}

fn assert_stopped(bench: &Bench, run: &str, reason: &str, message_start: &str) {
    assert!(
        !bench.book.is_active(run),
        "the keys of a stopped run are gone"
    );
    let runs = Runs::new(bench.database.clone());
    let record = runs.get(run).expect("reads");
    assert_eq!(record.status, RunStatus::Limit);
    assert_eq!(record.stop_reason.as_deref(), Some(reason));
    assert!(record.finished_at.is_some());
    let events = runs.events(run).expect("reads");
    let [.., reached, last] = events.as_slice() else {
        panic!("the reason and the stop are events");
    };
    assert_eq!(
        (reached.level.as_str(), reached.step.as_str()),
        ("error", "limit")
    );
    assert!(
        reached.message.starts_with(message_start),
        "{}",
        reached.message
    );
    assert_eq!(
        (
            last.level.as_str(),
            last.step.as_str(),
            last.message.as_str()
        ),
        ("info", "run", "limitStop")
    );
}

#[test]
fn the_spend_limit_stops_the_run_before_the_signature_that_would_pass_it() {
    let mut bench = Bench::new();
    let run = run_with(&mut bench, "2", 150, 6);
    let native = request(&bench, &run, "native-ethereum");
    bench.sign(&native).expect("$1.89 of $2");
    assert_eq!(bench.sign(&native), Err(RunError::Stopped(LimitHit::Spend)));
    assert_stopped(
        &bench,
        &run,
        "spend",
        "limitReached; limit=spend; spent=1.89; max=2",
    );
    assert_eq!(bench.sign(&native), Err(RunError::Stopped(LimitHit::Spend)));
    let record = Runs::new(bench.database.clone()).get(&run).expect("reads");
    assert_eq!(
        (record.spent_usd, record.actions_done),
        (("189".to_owned(), 2), 1)
    );
}

#[test]
fn the_action_limit_stops_the_run_with_its_last_action() {
    let mut bench = Bench::new();
    let run = run_with(&mut bench, "800", 2, 6);
    let native = request(&bench, &run, "native-ethereum");
    bench.sign(&native).expect("first");
    bench.sign(&native).expect("second, the last one");
    assert_stopped(
        &bench,
        &run,
        "actions",
        "limitReached; limit=actions; actions=2; max=2",
    );
    assert_eq!(
        bench.sign(&native),
        Err(RunError::Stopped(LimitHit::Actions))
    );
}

#[test]
fn the_time_limit_stops_the_run_at_the_next_request_or_on_its_own() {
    let mut bench = Bench::new();
    let asked = run_with(&mut bench, "800", 150, 1);
    let quiet = run_with(&mut bench, "800", 150, 1);
    bench.clock.advance_ms(3_600_000);
    let native = request(&bench, &asked, "native-ethereum");
    assert_eq!(
        bench.sign(&native),
        Err(RunError::Stopped(LimitHit::Deadline))
    );
    assert_stopped(&bench, &asked, "deadline", "limitReached; limit=deadline");
    assert!(bench.book.is_active(&quiet));
    assert_eq!(bench.book.expire_due(&bench.database, bench.now()), 1);
    assert_stopped(&bench, &quiet, "deadline", "limitReached; limit=deadline");
}

#[test]
fn three_runs_sign_at_the_same_time_and_are_counted_apart() {
    let mut bench = Bench::new();
    let runs = [
        run_with(&mut bench, "800", 150, 6),
        run_with(&mut bench, "800", 150, 6),
        run_with(&mut bench, "5", 150, 6),
    ];
    let rounds = [4usize, 7, 4];
    thread::scope(|scope| {
        for (run, rounds) in runs.iter().zip(rounds) {
            let bench = &bench;
            scope.spawn(move || {
                let native = request(bench, run, "native-ethereum");
                for _ in 0..rounds {
                    let _ = bench.sign(&native);
                }
            });
        }
    });
    let store = Runs::new(bench.database.clone());
    let first = store.get(&runs[0]).expect("reads");
    assert_eq!(
        (first.spent_usd.clone(), first.actions_done),
        (("756".to_owned(), 2), 4)
    );
    let second = store.get(&runs[1]).expect("reads");
    assert_eq!(
        (second.spent_usd.clone(), second.actions_done),
        (("1323".to_owned(), 2), 7)
    );
    let third = store.get(&runs[2]).expect("reads");
    assert_eq!(
        (third.status, third.actions_done),
        (RunStatus::Limit, 2),
        "$3.78 of $5, the third passes it"
    );
    assert!(bench.book.is_active(&runs[0]) && bench.book.is_active(&runs[1]));
}
