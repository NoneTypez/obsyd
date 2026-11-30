//! `runs` of a permit (RN01a, ADR 0051): one transaction writes the run, its wallets and its allow list; the tally,
//! a stop with its reason and the event, interrupted runs after a restart, the wallets of active runs.

use super::test_support::{add_project, add_secret, memory_database};
use super::*;

pub(super) const T0: &str = "2026-11-21T18:00:00.000Z";
pub(super) const T1: &str = "2026-11-21T19:00:00.000Z";

pub(super) fn wallet(database: &Database, address: &str) -> String {
    let secret_id = add_secret(database);
    Wallets::new(database.clone())
        .insert(NewWallet {
            profile_id: None,
            chain_key: "evm".to_owned(),
            address: address.to_owned(),
            secret_id,
            origin: WalletOrigin::Generated,
            label: String::new(),
        })
        .expect("adds a wallet")
}

pub(super) fn permit(project_id: &str, wallet_ids: Vec<String>) -> NewRun {
    NewRun {
        plugin: None,
        id: new_id(),
        project_id: Some(project_id.to_owned()),
        max_usd: ("800".to_owned(), 0),
        max_actions: 150,
        deadline: "2026-11-22T00:00:00.000Z".to_owned(),
        approved_at: T0.to_owned(),
        wallet_ids,
        retry_of: None,
        allow: vec![
            Allowed {
                kind: AllowKind::Recipient,
                chain_key: "evm:1".to_owned(),
                address: "0x1111111111111111111111111111111111111111".to_owned(),
            },
            Allowed {
                kind: AllowKind::Contract,
                chain_key: "evm:1".to_owned(),
                address: "0x2222222222222222222222222222222222222222".to_owned(),
            },
        ],
    }
}

pub(super) fn setup() -> (Database, Runs, String, String) {
    let database = memory_database();
    let project = add_project(&database);
    let wallet = wallet(&database, "0x00000000000000000000000000000000000000a1");
    (database.clone(), Runs::new(database), project, wallet)
}

#[test]
fn a_permit_writes_the_run_its_wallets_and_its_allow_list() {
    let (_, runs, project, wallet) = setup();
    let permit = permit(&project, vec![wallet.clone()]);
    runs.create(&permit).expect("writes");
    let record = runs.get(&permit.id).expect("reads");
    assert_eq!(record.status, RunStatus::Running);
    assert_eq!(record.stop_reason, None);
    assert_eq!(record.max_usd, ("800".to_owned(), 0));
    assert_eq!(record.max_actions, 150);
    assert_eq!(record.spent_usd, ("0".to_owned(), 0));
    assert_eq!(record.actions_done, 0);
    assert_eq!(runs.wallets_of(&permit.id).expect("reads"), vec![wallet]);
    assert_eq!(runs.allow_list(&permit.id).expect("reads"), permit.allow);
}

#[test]
fn a_permit_with_an_unknown_wallet_writes_nothing() {
    let (database, runs, project, wallet) = setup();
    let permit = permit(&project, vec![wallet, new_id()]);
    assert!(runs.create(&permit).is_err());
    let count: i64 = database
        .with(|conn| Ok(conn.query_row("SELECT count(*) FROM runs", [], |row| row.get(0))?))
        .expect("counts");
    assert_eq!(count, 0);
}

#[test]
fn the_tally_is_written_exactly() {
    let (_, runs, project, wallet) = setup();
    let permit = permit(&project, vec![wallet]);
    runs.create(&permit).expect("writes");
    runs.record_tally(&permit.id, ("300000000000000001", 18), 3)
        .expect("records");
    let record = runs.get(&permit.id).expect("reads");
    assert_eq!(record.spent_usd, ("300000000000000001".to_owned(), 18));
    assert_eq!(record.actions_done, 3);
}

#[test]
fn a_stop_keeps_its_status_reason_time_and_event() {
    let (_, runs, project, wallet) = setup();
    let permit = permit(&project, vec![wallet]);
    runs.create(&permit).expect("writes");
    let stop = RunStop {
        status: RunStatus::Limit,
        reason: "spend".to_owned(),
        at: T1.to_owned(),
        event: limit_row("limitReached; spent=799.5; limit=800"),
    };
    runs.stop(&permit.id, &stop).expect("stops");
    let record = runs.get(&permit.id).expect("reads");
    assert_eq!(record.status, RunStatus::Limit);
    assert_eq!(record.stop_reason.as_deref(), Some("spend"));
    assert_eq!(record.finished_at.as_deref(), Some(T1));
    let events = runs.events(&permit.id).expect("reads");
    assert_eq!(events.len(), 1);
    assert_eq!(events[0].level, "error");
    assert_eq!(events[0].step, "limit");
    assert_eq!(events[0].message, stop.event.message);
}

#[test]
fn a_refusal_is_an_event_of_the_run() {
    let (_, runs, project, wallet) = setup();
    let permit = permit(&project, vec![wallet]);
    runs.create(&permit).expect("writes");
    let row = EventRow {
        item: None,
        ts: T1.to_owned(),
        level: "warn",
        step: "sign".to_owned(),
        message: "refused; reason=claim".to_owned(),
        attempt: None,
    };
    runs.event(&permit.id, &row).expect("writes");
    let events = runs.events(&permit.id).expect("reads");
    assert_eq!(events.len(), 1);
    assert_eq!(events[0].message, "refused; reason=claim");
}

#[test]
fn running_runs_are_interrupted_after_a_restart_and_stopped_ones_stay() {
    let (_, runs, project, wallet) = setup();
    let (first, second) = (
        permit(&project, vec![wallet.clone()]),
        permit(&project, vec![wallet]),
    );
    runs.create(&first).expect("writes");
    runs.create(&second).expect("writes");
    let stop = RunStop {
        status: RunStatus::Limit,
        reason: "actions".to_owned(),
        at: T1.to_owned(),
        event: limit_row("limitReached"),
    };
    runs.stop(&second.id, &stop).expect("stops");
    assert_eq!(runs.interrupt_running(T1, &[]).expect("interrupts"), 1);
    assert_eq!(
        runs.get(&first.id).expect("reads").status,
        RunStatus::Interrupted
    );
    assert_eq!(
        runs.get(&second.id).expect("reads").status,
        RunStatus::Limit
    );
}

#[test]
fn only_wallets_of_running_runs_are_busy() {
    let (database, runs, project, wallet) = setup();
    let idle = wallet_of(&database);
    let permit = permit(&project, vec![wallet.clone()]);
    runs.create(&permit).expect("writes");
    let asked = vec![wallet.clone(), idle.clone()];
    assert_eq!(runs.busy_wallets(&asked).expect("reads"), vec![wallet]);
    runs.interrupt_running(T1, &[]).expect("interrupts");
    assert!(runs.busy_wallets(&asked).expect("reads").is_empty());
}

pub(super) fn wallet_of(database: &Database) -> String {
    wallet(database, "0x00000000000000000000000000000000000000b2")
}

#[test]
fn the_allow_list_and_stop_reason_are_kept_by_the_schema() {
    let (database, runs, project, wallet) = setup();
    let mut permit = permit(&project, vec![wallet]);
    permit.allow.push(permit.allow[0].clone());
    assert!(
        runs.create(&permit).is_err(),
        "one address once per kind and network"
    );
    let bad = database.with(|conn| {
        Ok(conn.execute(
            "INSERT INTO run_allowlist (id, run_id, kind, chain_key, address) VALUES (?1, ?2, 'other', 'evm:1', 'x')",
            (new_id(), new_id()),
        )?)
    });
    assert!(bad.is_err());
}

pub(super) fn limit_row(message: &str) -> EventRow {
    EventRow {
        item: None,
        ts: T1.to_owned(),
        level: "error",
        step: "limit".to_owned(),
        message: message.to_owned(),
        attempt: None,
    }
}
