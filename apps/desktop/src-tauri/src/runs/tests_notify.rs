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

// RN05 (ADR 0090): the end of a run of a project is heard with its names and counts from memory, for the system
// notification.

const TWO: &str = "native-zero-nonce-zero-tip";

fn ends(bench: &Bench) -> Arc<Mutex<Vec<RunEnd>>> {
    let heard = Arc::new(Mutex::new(Vec::new()));
    let sink = Arc::clone(&heard);
    bench.book.on_end(move |end| {
        sink.lock().expect("the list").push(end.clone());
    });
    heard
}

fn through(bench: &Bench, run: &str, error: Option<&'static str>) {
    let (db, now) = (&bench.database, bench.now());
    let step = Word::of("claim");
    let item = bench
        .book
        .items_of(run)
        .into_iter()
        .find(|it| it.status == crate::db::ItemStatus::Queued)
        .expect("a waiting target")
        .id;
    bench
        .book
        .start_item(db, (run, &item), &step, now)
        .expect("starts");
    let error = error.map(Word::of);
    bench
        .book
        .finish_item(db, (run, &item), (&step, error.as_ref()), now)
        .expect("ends");
}

fn only(heard: &Arc<Mutex<Vec<RunEnd>>>) -> RunEnd {
    let heard = heard.lock().expect("the list");
    assert_eq!(heard.len(), 1, "one end: {heard:?}");
    heard[0].clone()
}

#[test]
fn a_done_run_is_heard_with_its_names_and_targets() {
    let mut bench = Bench::new();
    let heard = ends(&bench);
    let run = bench.approve(&bench.permit(&[NAME, TWO]));
    through(&bench, &run, None);
    through(&bench, &run, None);
    assert!(bench.book.complete(&bench.database, &run, bench.now()));

    let end = only(&heard);
    assert_eq!(end.run, run);
    assert_eq!(end.status, RunStatus::Done);
    assert_eq!(end.project, "Fictional project");
    assert_eq!(end.plugin, None);
    assert_eq!((end.targets, end.failed), (2, 0));
}

#[test]
fn a_run_done_with_errors_counts_its_failed_targets() {
    let mut bench = Bench::new();
    let heard = ends(&bench);
    let run = bench.approve(&bench.permit(&[NAME, TWO]));
    through(&bench, &run, Some("rpc"));
    through(&bench, &run, None);
    assert!(bench.book.complete(&bench.database, &run, bench.now()));

    let end = only(&heard);
    assert_eq!(end.status, RunStatus::DoneErrors);
    assert_eq!((end.targets, end.failed), (2, 1));
}

#[test]
fn a_stop_at_the_deadline_and_a_stop_by_the_person_are_heard() {
    let mut bench = Bench::new();
    let heard = ends(&bench);
    let late = bench.approve(&bench.permit(&[NAME]));
    let far = bench.now() + 1_000 * 3_600_000;
    assert_eq!(bench.book.expire_due(&bench.database, far), 1);
    assert_eq!(only(&heard).status, RunStatus::Limit);
    assert_eq!(only(&heard).run, late);

    heard.lock().expect("the list").clear();
    let run = bench.approve(&bench.permit(&[TWO]));
    assert!(bench.book.cancel(&bench.database, &run, bench.now()));
    assert_eq!(only(&heard).status, RunStatus::Stopped);
}

#[test]
fn a_crash_while_the_database_is_closed_is_heard_with_its_names() {
    let mut bench = Bench::new();
    let heard = ends(&bench);
    let run = bench.approve(&bench.permit(&[NAME]));
    let closed = crate::db::Database::default();
    assert!(
        bench
            .book
            .crash(&closed, &run, &Word::of("claim"), bench.now())
    );

    let end = only(&heard);
    assert_eq!(end.status, RunStatus::Failed);
    assert_eq!(end.project, "Fictional project");
    assert_eq!(end.targets, 1);
}

#[test]
fn a_start_a_pause_and_a_run_without_a_project_are_not_heard() {
    let mut bench = Bench::new();
    let heard = ends(&bench);
    let run = bench.approve(&bench.permit(&[NAME]));
    let (db, now) = (bench.database.clone(), bench.now());
    bench.book.pause(&db, &run, now).expect("pauses");
    bench.book.resume(&db, &run, now).expect("resumes");
    let mut permit = bench.permit(&[TWO]);
    permit.project_id = None;
    let single = bench.approve(&permit);
    assert!(bench.book.cancel(&db, &single, now));

    assert!(heard.lock().expect("the list").is_empty());
}

#[test]
fn the_words_of_an_end_hold_no_address_amount_or_key() {
    let mut bench = Bench::new();
    let heard = ends(&bench);
    let run = bench.approve(&bench.permit(&[NAME, TWO]));
    bench
        .sign(&super::testing::request(&bench, &run, NAME))
        .expect("signs");
    through(&bench, &run, Some("rpc"));
    through(&bench, &run, None);
    assert!(bench.book.complete(&bench.database, &run, bench.now()));
    let end = only(&heard);
    assert_eq!(end.status, RunStatus::DoneErrors);

    let addresses: Vec<String> = [0xa0_u8, 0xa1]
        .map(|byte| crate::signer::evm::EvmAddress::from_bytes([byte; 20]).to_string())
        .into();
    let keys = [
        super::testing::vector(NAME).key,
        super::testing::vector(TWO).key,
    ];
    for lang in [crate::notify::Lang::En, crate::notify::Lang::Ru] {
        let notice = crate::notify::notice_of(&end, lang).expect("a notice");
        let words = format!("{}\n{}", notice.title, notice.body);
        assert!(!words.contains("0x") && !words.contains('$'), "{words}");
        for secret in addresses.iter().chain(&keys) {
            let bare = secret.trim_start_matches("0x").to_lowercase();
            assert!(!words.to_lowercase().contains(&bare), "{words}");
        }
        let digits: String = words.chars().filter(char::is_ascii_digit).collect();
        assert_eq!(digits, "1", "only the count of failed targets: {words}");
    }
}
