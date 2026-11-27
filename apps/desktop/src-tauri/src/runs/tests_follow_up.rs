//! Criterion 2 of RN01b (ADR 0020): «Retry failed» is a new run of only the failed targets, under the same limits
//! and allow list, with new keys and a link to the run it retries; «resume» of a run cut short takes the targets
//! that did not start, never a failed one or one given a signature in flight.

use super::testing::{Bench, NAMES, request};
use super::*;
use crate::db::{ItemStatus, RunStatus, Runs};

fn step() -> Word {
    Word::of("claim")
}

/// A run of the five wallets: the first three done, the last two failed.
fn run_with_two_failed(bench: &mut Bench) -> String {
    let run = bench.approve(&bench.permit(&NAMES));
    let (db, now) = (bench.database.clone(), bench.now());
    for (at, item) in bench.book.items_of(&run).into_iter().enumerate() {
        bench
            .book
            .start_item(&db, (&run, &item.id), &step(), now)
            .expect("starts");
        let failure = (at >= 3).then(|| Word::of("gas"));
        bench
            .book
            .finish_item(&db, (&run, &item.id), (&step(), failure.as_ref()), now)
            .expect("ends");
    }
    assert!(bench.book.complete(&db, &run, now));
    run
}

fn wallets(bench: &Bench, run: &str) -> Vec<String> {
    let items = Runs::new(bench.database.clone()).items(run).expect("items");
    items.into_iter().filter_map(|it| it.wallet_id).collect()
}

#[test]
fn retry_failed_runs_only_the_failed_targets_within_the_same_limits() {
    let mut bench = Bench::new();
    let first = run_with_two_failed(&mut bench);
    let now = bench.now();
    let retry = bench
        .book
        .retry_failed(&mut bench.vault, &bench.database, &first, now)
        .expect("a new run");
    assert_ne!(retry, first);
    assert_eq!(
        wallets(&bench, &retry),
        vec![bench.wallet(NAMES[3]), bench.wallet(NAMES[4])]
    );
    let runs = Runs::new(bench.database.clone());
    let (old, new) = (
        runs.get(&first).expect("old"),
        runs.get(&retry).expect("new"),
    );
    assert_eq!(old.status, RunStatus::DoneErrors);
    assert_eq!(new.status, RunStatus::Running);
    assert_eq!(new.retry_of.as_deref(), Some(first.as_str()));
    assert_eq!(
        (new.max_usd, new.max_actions),
        (old.max_usd, old.max_actions)
    );
    assert_eq!(new.project_id, old.project_id);
    assert_eq!(
        runs.allow_list(&retry).expect("new"),
        runs.allow_list(&first).expect("old")
    );
    let first_line = runs.events(&retry).expect("events").remove(0).message;
    assert_eq!(first_line, "start; limit=800; actions=150; hours=6");
    let done_wallet = bench.sign(&request(&bench, &retry, NAMES[0]));
    assert_eq!(done_wallet, Err(RunError::WalletNotInRun));
    for item in bench.book.items_of(&retry) {
        assert_eq!((item.status, item.attempts), (ItemStatus::Queued, 0));
    }
}

#[test]
fn resume_takes_the_targets_that_did_not_start_and_never_one_signed_in_flight() {
    let mut bench = Bench::new();
    // The third target signs on a network with a price of its coin.
    let order = [NAMES[1], NAMES[2], NAMES[0], NAMES[3], NAMES[4]];
    let run = bench.approve(&bench.permit(&order));
    let (db, now) = (bench.database.clone(), bench.now());
    let items = bench.book.items_of(&run);
    for item in &items[..3] {
        bench
            .book
            .start_item(&db, (&run, &item.id), &step(), now)
            .expect("starts");
    }
    let done = (Word::of("claim"), None);
    bench
        .book
        .finish_item(&db, (&run, &items[0].id), (&done.0, done.1), now)
        .expect("done");
    let rpc = Word::of("rpc");
    bench
        .book
        .finish_item(&db, (&run, &items[1].id), (&step(), Some(&rpc)), now)
        .expect("failed");
    bench
        .sign(&request(&bench, &run, order[2]))
        .expect("signed in flight");
    assert!(bench.book.cancel(&db, &run, now));
    bench
        .book
        .finish_item(&db, (&run, &items[2].id), (&step(), Some(&rpc)), now)
        .expect("its executor");
    let rest = bench
        .book
        .resume_rest(&mut bench.vault, &db, &run, now)
        .expect("resumes");
    assert_eq!(
        wallets(&bench, &rest),
        vec![bench.wallet(order[3]), bench.wallet(order[4])]
    );
    let failed = bench
        .book
        .retry_failed(&mut bench.vault, &db, &run, now)
        .expect("retries");
    assert_eq!(
        wallets(&bench, &failed),
        vec![bench.wallet(order[1]), bench.wallet(order[2])]
    );
}

#[test]
fn an_interrupted_run_resumes_its_targets_that_did_not_start() {
    let mut bench = Bench::new();
    let run = bench.approve(&bench.permit(&NAMES[..2]));
    bench.book.forget_for_test(&run);
    assert_eq!(bench.book.recover(&bench.database, bench.now()), 1);
    let now = bench.now();
    let rest = bench
        .book
        .resume_rest(&mut bench.vault, &bench.database, &run, now)
        .expect("resumes");
    assert_eq!(
        wallets(&bench, &rest),
        vec![bench.wallet(NAMES[0]), bench.wallet(NAMES[1])]
    );
}

#[test]
fn a_follow_up_needs_an_ended_run_of_a_project_and_an_unlocked_vault() {
    let mut bench = Bench::new();
    let going = bench.approve(&bench.permit(&NAMES[..1]));
    let now = bench.now();
    let still = bench
        .book
        .retry_failed(&mut bench.vault, &bench.database, &going, now);
    assert_eq!(still, Err(RunError::StillGoing));
    let unknown = bench
        .book
        .retry_failed(&mut bench.vault, &bench.database, "nope", now);
    assert_eq!(unknown, Err(RunError::UnknownRun));
    let single = bench.approve(&Permit {
        plugin: None,
        project_id: None,
        ..bench.permit(&NAMES[..1])
    });
    assert!(bench.book.cancel(&bench.database, &single, now));
    let refused = bench
        .book
        .resume_rest(&mut bench.vault, &bench.database, &single, now);
    assert_eq!(refused, Err(RunError::NoFollowUp));
    let failed = run_with_two_failed(&mut bench);
    bench.vault.lock();
    let locked = bench
        .book
        .retry_failed(&mut bench.vault, &bench.database, &failed, now);
    assert_eq!(locked, Err(RunError::Locked));
    let nothing = {
        bench.unlock();
        bench
            .book
            .resume_rest(&mut bench.vault, &bench.database, &failed, now)
    };
    assert_eq!(nothing, Err(RunError::NoWallets));
}
