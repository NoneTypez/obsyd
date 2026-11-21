//! Q26 option A ([[0006]] p. 4): locking the vault does not stop a running run. Its keys were taken when it was
//! allowed; the database is closed while locked, so the tally is kept in memory and written when it opens again.
//! Runs that a restart cut short become `interrupted`; running ones in this process stay.

use super::testing::{Bench, request, vector};
use crate::db::{RunStatus, Runs};

#[test]
fn a_running_run_signs_after_the_vault_locks_and_its_tally_is_written_on_unlock() {
    let mut bench = Bench::new();
    let run = bench.approve(&bench.permit(&["native-ethereum"]));
    bench.vault.lock();
    let signed = bench
        .sign(&request(&bench, &run, "native-ethereum"))
        .expect("signs while locked");
    assert_eq!(signed.raw, vector("native-ethereum").raw);
    assert_eq!(bench.book.tally(&run).expect("active").actions(), 1);
    bench.unlock();
    let runs = Runs::new(bench.database.clone());
    assert_eq!(
        runs.get(&run).expect("reads").actions_done,
        0,
        "not written yet"
    );
    bench.book.flush(&bench.database);
    let record = runs.get(&run).expect("reads");
    assert_eq!(
        (record.spent_usd, record.actions_done),
        (("189".to_owned(), 2), 1)
    );
}

#[test]
fn a_stop_while_locked_is_written_on_unlock() {
    let mut bench = Bench::new();
    let mut permit = bench.permit(&["native-ethereum"]);
    permit.limits.max_actions = Some(1);
    let run = bench.approve(&permit);
    bench.vault.lock();
    bench
        .sign(&request(&bench, &run, "native-ethereum"))
        .expect("signs while locked");
    assert!(!bench.book.is_active(&run));
    bench.unlock();
    bench.book.flush(&bench.database);
    let record = Runs::new(bench.database.clone()).get(&run).expect("reads");
    assert_eq!(record.status, RunStatus::Limit);
    assert_eq!(record.stop_reason.as_deref(), Some("actions"));
    assert_eq!(record.actions_done, 1);
}

#[test]
fn after_an_unlock_only_runs_this_process_no_longer_holds_are_interrupted() {
    let mut bench = Bench::new();
    let live = bench.approve(&bench.permit(&["native-ethereum"]));
    let orphan = bench.approve(&bench.permit(&["native-ethereum"]));
    bench.book.forget_for_test(&orphan);
    bench.vault.lock();
    bench.unlock();
    assert_eq!(bench.book.recover(&bench.database, bench.now()), 1);
    let runs = Runs::new(bench.database.clone());
    assert_eq!(runs.get(&live).expect("reads").status, RunStatus::Running);
    assert_eq!(
        runs.get(&orphan).expect("reads").status,
        RunStatus::Interrupted
    );
    assert!(bench.book.is_active(&live));
}
