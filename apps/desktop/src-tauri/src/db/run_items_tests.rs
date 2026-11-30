//! Items, events and links of a run (RN01b, ADR 0078): a permit writes a waiting item per wallet; an item keeps
//! its status, attempts, steps, signatures and error word; an event may name its item; a retry names its run.

use super::runs_tests::{T0, T1, permit, setup};
use super::*;

#[test]
fn a_permit_writes_a_waiting_item_per_wallet_in_order() {
    let (database, runs, project, first) = setup();
    let second = super::runs_tests::wallet(&database, "0x00000000000000000000000000000000000000c1");
    let run = permit(&project, vec![first.clone(), second.clone()]);
    runs.create(&run).expect("writes");
    let items = runs.items(&run.id).expect("reads");
    let wallets: Vec<_> = items.iter().map(|i| i.wallet_id.clone()).collect();
    assert_eq!(wallets, vec![Some(first), Some(second)]);
    for item in &items {
        assert_eq!(item.status, ItemStatus::Queued);
        assert_eq!((item.attempts, item.steps_done, item.actions), (0, 0, 0));
        assert_eq!(
            (item.profile_id.as_deref(), item.error.as_deref()),
            (None, None)
        );
    }
}

#[test]
fn an_item_keeps_what_was_written_of_it() {
    let (_, runs, project, wallet) = setup();
    let run = permit(&project, vec![wallet]);
    runs.create(&run).expect("writes");
    let mut item = runs.items(&run.id).expect("reads").remove(0);
    item.status = ItemStatus::Failed;
    item.attempts = 4;
    item.steps_done = 1;
    item.actions = 2;
    item.error = Some("gas".to_owned());
    runs.write_item(&item).expect("writes the item");
    assert_eq!(runs.items(&run.id).expect("reads"), vec![item]);
}

#[test]
fn an_event_may_name_its_item() {
    let (_, runs, project, wallet) = setup();
    let run = permit(&project, vec![wallet]);
    runs.create(&run).expect("writes");
    let item = runs.items(&run.id).expect("reads").remove(0).id;
    let row = EventRow {
        item: Some(item.clone()),
        ts: T1.to_owned(),
        level: "info",
        step: "claim".to_owned(),
        message: "itemStart".to_owned(),
        attempt: None,
    };
    runs.event(&run.id, &row).expect("writes");
    let events = runs.events(&run.id).expect("reads");
    assert_eq!(events.len(), 1);
    assert_eq!(events[0].item.as_deref(), Some(item.as_str()));
    assert_eq!(events[0].step, "claim");
}

#[test]
fn a_run_reads_back_its_project_times_and_the_run_it_retries() {
    let (_, runs, project, wallet) = setup();
    let first = permit(&project, vec![wallet.clone()]);
    runs.create(&first).expect("writes");
    let retry = NewRun {
        plugin: None,
        retry_of: Some(first.id.clone()),
        ..permit(&project, vec![wallet])
    };
    runs.create(&retry).expect("writes");
    let record = runs.get(&retry.id).expect("reads");
    assert_eq!(record.retry_of.as_deref(), Some(first.id.as_str()));
    assert_eq!(record.project_id.as_deref(), Some(project.as_str()));
    assert_eq!(record.approved_at, T0);
    assert_eq!(record.deadline, retry.deadline);
    assert_eq!(runs.get(&first.id).expect("reads").retry_of, None);
}

#[test]
fn a_run_can_pause_and_end_with_errors() {
    let (_, runs, project, wallet) = setup();
    let run = permit(&project, vec![wallet]);
    runs.create(&run).expect("writes");
    runs.set_status(&run.id, RunStatus::Paused).expect("pauses");
    assert_eq!(runs.get(&run.id).expect("reads").status, RunStatus::Paused);
    let end = RunEnd {
        status: RunStatus::DoneErrors,
        at: T1.to_owned(),
        event: EventRow {
            level: "warn",
            step: "run".to_owned(),
            ..super::runs_tests::limit_row("doneErrors; n=1")
        },
    };
    runs.finish(&run.id, &end).expect("ends");
    assert_eq!(
        runs.get(&run.id).expect("reads").status,
        RunStatus::DoneErrors
    );
}

#[test]
fn a_paused_run_still_holds_its_wallets() {
    let (_, runs, project, wallet) = setup();
    let run = permit(&project, vec![wallet.clone()]);
    runs.create(&run).expect("writes");
    runs.set_status(&run.id, RunStatus::Paused).expect("pauses");
    assert_eq!(
        runs.busy_wallets(std::slice::from_ref(&wallet))
            .expect("reads"),
        vec![wallet]
    );
}

#[test]
fn an_interrupted_run_settles_its_items_and_says_so() {
    let (database, runs, project, first) = setup();
    let (second, third) = (
        super::runs_tests::wallet(&database, "0x00000000000000000000000000000000000000c2"),
        super::runs_tests::wallet(&database, "0x00000000000000000000000000000000000000c3"),
    );
    let run = permit(&project, vec![first, second, third]);
    runs.create(&run).expect("writes");
    let mut items = runs.items(&run.id).expect("reads");
    items[0].status = ItemStatus::Running;
    items[0].actions = 1;
    items[1].status = ItemStatus::Running;
    for item in &items {
        runs.write_item(item).expect("writes");
    }
    assert_eq!(runs.interrupt_running(T1, &[]).expect("interrupts"), 1);
    let settled: Vec<_> = runs
        .items(&run.id)
        .expect("reads")
        .into_iter()
        .map(|item| (item.status, item.error))
        .collect();
    assert_eq!(
        settled,
        vec![
            (ItemStatus::Failed, Some("interrupted".to_owned())),
            (ItemStatus::Stopped, None),
            (ItemStatus::Stopped, None),
        ]
    );
    let events = runs.events(&run.id).expect("reads");
    assert_eq!(
        events.last().map(|e| e.message.as_str()),
        Some("interrupted")
    );
}
