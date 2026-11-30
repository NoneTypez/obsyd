//! The attempt of a line (L02, ADR 0095): written with the line, the attempt its target was on at that moment, so
//! an old line keeps «attempt 2» after the target tried again. A line about the whole run has none.

use super::testing::{Bench, NAMES};
use super::*;
use crate::db::Runs;

#[test]
fn a_line_about_a_target_keeps_the_attempt_it_was_written_on() {
    let mut bench = Bench::new();
    let run = bench.approve(&bench.permit(&NAMES[..1]));
    let id = bench.book.items_of(&run)[0].id.clone();
    let at = (run.as_str(), id.as_str());
    let (db, now, book) = (&bench.database, bench.now(), &bench.book);
    let (claim, rpc) = (Word::of("claim"), Word::of("rpc"));
    book.start_item(db, at, &claim, now).expect("starts");
    book.retry_item(db, at, (&claim, &rpc), now)
        .expect("retries");
    book.retry_item(db, at, (&claim, &rpc), now)
        .expect("retries again");
    book.finish_item(db, at, (&claim, None), now).expect("ends");
    let attempts: Vec<(String, Option<u32>)> = Runs::new(db.clone())
        .events(&run)
        .expect("events")
        .into_iter()
        .map(|line| (line.message, line.attempt))
        .collect();
    let start = attempts[0].0.clone();
    assert!(start.starts_with("start"), "{start}");
    assert_eq!(
        attempts,
        [
            (start, None),
            ("itemStart".to_owned(), Some(1)),
            ("retry; n=2; err=rpc".to_owned(), Some(2)),
            ("retry; n=3; err=rpc".to_owned(), Some(3)),
            ("itemDone".to_owned(), Some(3)),
        ]
    );
}

#[test]
fn a_line_about_a_target_that_never_started_has_no_attempt() {
    let mut bench = Bench::new();
    let run = bench.approve(&bench.permit(&NAMES[..1]));
    assert!(bench.book.cancel(&bench.database, &run, bench.now()));
    let lines = Runs::new(bench.database.clone())
        .events(&run)
        .expect("events");
    assert!(lines.iter().all(|line| line.attempt.is_none()), "{lines:?}");
}
