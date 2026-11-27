//! The window hears every change of a run's status (RN02, ADR 0086): a start, a pause, a resume and every end,
//! with the run's id and its new status only.

use std::sync::{Arc, Mutex};

use super::testing::Bench;
use super::*;
use crate::db::RunStatus;

const NAME: &str = "native-ethereum";

fn heard(bench: &Bench) -> Arc<Mutex<Vec<(String, RunStatus)>>> {
    let heard = Arc::new(Mutex::new(Vec::new()));
    let sink = Arc::clone(&heard);
    bench.book.on_change(move |run, status| {
        sink.lock()
            .expect("the list")
            .push((run.to_owned(), status));
    });
    heard
}

#[test]
fn a_start_a_pause_a_resume_and_a_stop_are_heard_in_order() {
    let mut bench = Bench::new();
    let heard = heard(&bench);
    let run = bench.approve(&bench.permit(&[NAME]));
    let (db, now) = (bench.database.clone(), bench.now());
    bench.book.pause(&db, &run, now).expect("pauses");
    bench.book.resume(&db, &run, now).expect("resumes");
    assert!(bench.book.cancel(&db, &run, now));

    let statuses: Vec<RunStatus> = heard
        .lock()
        .expect("the list")
        .iter()
        .map(|(_, s)| *s)
        .collect();
    assert_eq!(
        statuses,
        [
            RunStatus::Running,
            RunStatus::Paused,
            RunStatus::Running,
            RunStatus::Stopped
        ]
    );
    assert!(
        heard
            .lock()
            .expect("the list")
            .iter()
            .all(|(id, _)| *id == run)
    );
}

#[test]
fn an_end_is_heard_even_while_the_database_is_closed() {
    let mut bench = Bench::new();
    let heard = heard(&bench);
    let run = bench.approve(&bench.permit(&[NAME]));
    let closed = crate::db::Database::default();
    assert!(
        bench
            .book
            .crash(&closed, &run, &Word::of("claim"), bench.now())
    );

    let last = heard.lock().expect("the list").last().cloned();
    assert_eq!(last, Some((run, RunStatus::Failed)));
}
