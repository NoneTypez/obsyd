//! The runs window (RN02, ADR 0086): the list reads the runs of projects with their status as the window names
//! it, the exact tally and the times; pause and resume act on a run of this process only.

use super::{RunControlError, RunState, control_with, list_with};
use crate::db::RunStatus;
use crate::runs::testing::Bench;

const NAME: &str = "native-ethereum";

#[test]
fn every_stored_status_has_its_window_state() {
    let pairs = [
        (RunStatus::Running, RunState::Running),
        (RunStatus::Paused, RunState::Paused),
        (RunStatus::Stopped, RunState::Stopped),
        (RunStatus::Limit, RunState::Limit),
        (RunStatus::Done, RunState::Done),
        (RunStatus::DoneErrors, RunState::DoneErrors),
        (RunStatus::Failed, RunState::Failed),
        (RunStatus::Interrupted, RunState::Interrupted),
    ];
    for (stored, state) in pairs {
        assert_eq!(RunState::from(stored), state);
    }
}

#[test]
fn the_list_reads_a_run_of_a_project_with_its_limits() {
    let mut bench = Bench::new();
    let run = bench.approve(&bench.permit(&[NAME]));

    let rows = list_with(&bench.database).expect("reads");

    assert_eq!(rows.len(), 1);
    let row = &rows[0];
    assert_eq!(row.id, run);
    assert_eq!(row.status, RunState::Running);
    assert_eq!((row.actions.done, row.actions.total), (0, Some(150)));
    assert_eq!(row.spent.raw, "0");
    let limit = row.limit.as_ref().expect("a spend limit");
    assert_eq!((limit.raw.as_str(), limit.decimals), ("800", 0));
    assert!(row.deadline.is_some() && row.finished_at.is_none());
    assert_eq!(
        (row.targets.total, row.targets.failed, row.targets.stopped),
        (1, 0, 0)
    );
}

#[test]
fn pause_and_resume_act_on_a_run_that_goes_on() {
    let mut bench = Bench::new();
    let run = bench.approve(&bench.permit(&[NAME]));
    let (book, db, now) = (&bench.book, &bench.database, bench.now());

    control_with(book, db, &run, true, now).expect("pauses");
    assert_eq!(list_with(db).expect("reads")[0].status, RunState::Paused);
    assert_eq!(
        control_with(book, db, &run, true, now),
        Err(RunControlError::Paused)
    );
    control_with(book, db, &run, false, now).expect("resumes");
    assert_eq!(list_with(db).expect("reads")[0].status, RunState::Running);
    assert_eq!(
        control_with(book, db, &run, false, now),
        Err(RunControlError::NotPaused)
    );
}

#[test]
fn an_ended_or_unknown_run_is_refused() {
    let mut bench = Bench::new();
    let run = bench.approve(&bench.permit(&[NAME]));
    assert!(bench.book.cancel(&bench.database, &run, bench.now()));
    let (book, db, now) = (&bench.book, &bench.database, bench.now());

    assert_eq!(
        control_with(book, db, &run, true, now),
        Err(RunControlError::Ended)
    );
    assert_eq!(
        control_with(book, db, "nope", true, now),
        Err(RunControlError::UnknownRun)
    );
}
