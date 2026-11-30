//! The runs tab of the journal (L01, ADR 0094): the lines of every run of a project with their run's names, the
//! filters of the database, pages by place, the errors newer than the place seen and the choices of the filters.

use super::counts::{counts_with, filters_with, mark_seen_with};
use super::events::{LogQuery, LogSource, events_page, events_with};
use crate::commands::runs::LogLevel;
use crate::runs::Word;
use crate::runs::testing::Bench;

const ONE: &str = "native-ethereum";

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

/// A run of a project with a failed target, and a run without a project.
fn bench() -> (Bench, String) {
    let mut bench = Bench::new();
    let run = bench.approve(&bench.permit(&[ONE]));
    fail_first(&bench, &run);
    let mut lone = bench.permit(&[ONE]);
    lone.project_id = None;
    bench.approve(&lone);
    (bench, run)
}

#[test]
fn the_journal_reads_the_lines_of_runs_of_projects_with_their_names() {
    let (bench, run) = bench();

    let page = events_with(&bench.database, &LogQuery::default()).expect("reads");

    let events: Vec<&str> = page.lines.iter().map(|l| l.event.as_str()).collect();
    assert_eq!(events, ["start", "itemStart", "failedItem"]);
    assert_eq!(page.total, 3);
    assert!(!page.more);
    let failed = &page.lines[2];
    assert_eq!(failed.level, LogLevel::Error);
    assert_eq!(failed.source, LogSource::Run);
    assert_eq!(failed.step, "claim");
    assert!(failed.unread);
    assert!(
        failed
            .target
            .as_deref()
            .is_some_and(|name| name.starts_with("0x"))
    );
    let named = failed.run.as_ref().expect("a run");
    assert_eq!(
        (named.id.as_str(), named.project.as_str()),
        (run.as_str(), "Fictional project")
    );
    assert_eq!(named.plugin, None);
    assert_eq!(failed.vars[0].name, "err");
    assert_eq!(failed.attempt, Some(1));
    assert_eq!(page.lines[0].attempt, None);
    assert!(!page.lines[0].unread);
}

#[test]
fn the_filters_and_the_order_go_to_the_database() {
    let (bench, run) = bench();
    let errors = LogQuery {
        level: Some(LogLevel::Error),
        ..LogQuery::default()
    };
    let claims = LogQuery {
        step: Some("claim".to_owned()),
        run: Some(run),
        oldest_first: true,
        ..LogQuery::default()
    };

    let errors = events_with(&bench.database, &errors).expect("reads");
    let claims = events_with(&bench.database, &claims).expect("reads");

    assert_eq!((errors.lines.len(), errors.total), (1, 1));
    let events: Vec<&str> = claims.lines.iter().map(|l| l.event.as_str()).collect();
    assert_eq!(events, ["itemStart", "failedItem"]);
}

#[test]
fn pages_go_on_before_the_oldest_shown_and_after_the_newest() {
    let (bench, _) = bench();
    let db = &bench.database;

    let newest = events_page(db, &LogQuery::default(), 2).expect("reads");
    let older = LogQuery {
        before: newest.oldest,
        ..LogQuery::default()
    };
    let older = events_page(db, &older, 2).expect("reads");
    let first = LogQuery {
        oldest_first: true,
        ..LogQuery::default()
    };
    let first = events_page(db, &first, 2).expect("reads");
    let after = LogQuery {
        after: first.newest,
        ..LogQuery::default()
    };
    let after = events_page(db, &after, 2).expect("reads");

    let events = |p: &super::events::LogEventsPage| {
        p.lines.iter().map(|l| l.event.clone()).collect::<Vec<_>>()
    };
    assert_eq!(events(&newest), ["itemStart", "failedItem"]);
    assert!(newest.more);
    assert_eq!(events(&older), ["start"]);
    assert!(!older.more);
    assert_eq!(events(&first), ["start", "itemStart"]);
    assert!(first.more);
    assert_eq!(events(&after), ["failedItem"]);
    assert_eq!(newest.total, 3);
}

#[test]
fn the_place_seen_only_moves_forward_and_ends_the_unread() {
    let (bench, run) = bench();
    let db = &bench.database;
    let page = events_with(db, &LogQuery::default()).expect("reads");
    let newest = page.newest.expect("a place");

    assert_eq!(counts_with(db, None).expect("counts").unread, 1);
    mark_seen_with(db, newest).expect("marks");
    mark_seen_with(db, 1).expect("keeps the later place");

    let counts = counts_with(db, Some(&run)).expect("counts");
    assert_eq!((counts.events, counts.unread), (3, 0));
    let again = events_with(db, &LogQuery::default()).expect("reads");
    assert!(again.lines.iter().all(|line| !line.unread));
}

#[test]
fn the_filters_offer_the_runs_and_steps_of_the_lines() {
    let (bench, run) = bench();

    let filters = filters_with(&bench.database).expect("reads");

    assert_eq!(filters.runs.len(), 1);
    assert_eq!(filters.runs[0].id, run);
    assert_eq!(filters.runs[0].project, "Fictional project");
    assert_eq!(filters.steps, ["claim", "run"]);
}
