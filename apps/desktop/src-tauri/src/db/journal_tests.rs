//! The journal (L01, ADR 0094): the lines of every run of a project at once, filtered by run, level and step in the
//! database, read by pages of their place (`rowid`), and the errors newer than the place the person last saw.

use super::test_support::{add_project, add_secret, memory_database};
use super::{
    Database, EventRow, Journal, JournalFilter, JournalPage, NewRun, NewWallet, Runs, WalletOrigin,
    Wallets,
};

const SHOWN: [&str; 3] = ["start", "itemDone", "failedItem"];

fn wallet(database: &Database) -> String {
    Wallets::new(database.clone())
        .insert(NewWallet {
            profile_id: None,
            chain_key: "evm".to_owned(),
            address: format!(
                "0x{}",
                super::new_id().replace('-', "")[..32].to_owned() + "00000000"
            ),
            secret_id: add_secret(database),
            origin: WalletOrigin::Imported,
            label: "Pool one".to_owned(),
        })
        .expect("adds a wallet")
}

fn run(database: &Database, project: Option<String>, started: &str) -> String {
    let id = super::new_id();
    let runs = Runs::new(database.clone());
    runs.create(&NewRun {
        id: id.clone(),
        project_id: project,
        max_usd: ("800".to_owned(), 0),
        max_actions: 150,
        deadline: "2026-11-13T22:00:00Z".to_owned(),
        approved_at: started.to_owned(),
        wallet_ids: vec![wallet(database)],
        allow: Vec::new(),
        retry_of: None,
        plugin: None,
    })
    .expect("creates");
    database
        .with(|conn| {
            conn.execute(
                "UPDATE runs SET started_at = ?1 WHERE id = ?2",
                (started, &id),
            )?;
            Ok(())
        })
        .expect("starts");
    id
}

fn line(database: &Database, run: &str, (level, step, message): (&'static str, &str, &str)) {
    let row = EventRow {
        item: None,
        ts: "2026-11-13T16:00:00Z".to_owned(),
        level,
        step: step.to_owned(),
        message: message.to_owned(),
        attempt: None,
    };
    Runs::new(database.clone())
        .event(run, &row)
        .expect("writes");
}

struct Bench {
    database: Database,
    first: String,
    second: String,
}

/// Two runs of a project and one without: lines the journal shows, a line it has no words for, a limit line.
fn bench() -> Bench {
    let database = memory_database();
    let project = add_project(&database);
    let first = run(&database, Some(project.clone()), "2026-11-13T10:00:00Z");
    let second = run(&database, Some(project), "2026-11-13T12:00:00Z");
    let lone = run(&database, None, "2026-11-13T14:00:00Z");
    line(&database, &first, ("info", "run", "start; limit=800"));
    line(&database, &first, ("info", "claim", "itemDone"));
    line(&database, &lone, ("info", "run", "start; limit=5"));
    line(&database, &second, ("info", "sign", "signed; kind=evm"));
    line(
        &database,
        &second,
        ("error", "claim", "failedItem; err=rpc"),
    );
    line(&database, &first, ("error", "daily", "failedItem; err=gas"));
    Bench {
        database,
        first,
        second,
    }
}

fn filter() -> JournalFilter<'static> {
    JournalFilter {
        keys: &SHOWN,
        run: None,
        level: None,
        step: None,
    }
}

fn messages(rows: &[super::JournalRow]) -> Vec<&str> {
    rows.iter().map(|row| row.message.as_str()).collect()
}

#[test]
fn the_journal_reads_shown_lines_of_runs_of_projects_oldest_first() {
    let b = bench();
    let journal = Journal::new(b.database.clone());

    let rows = journal
        .events(&filter(), JournalPage::Newest(10))
        .expect("reads");

    assert_eq!(
        messages(&rows),
        [
            "start; limit=800",
            "itemDone",
            "failedItem; err=rpc",
            "failedItem; err=gas"
        ]
    );
    assert_eq!(rows[0].run_id, b.first);
    assert_eq!(rows[0].project, "Fictional project");
    assert_eq!(rows[0].plugin, None);
    assert_eq!(
        (rows[0].level.as_str(), rows[0].step.as_str()),
        ("info", "run")
    );
    assert!(rows.windows(2).all(|pair| pair[0].seq < pair[1].seq));
    assert_eq!(journal.count(&filter()).expect("counts"), 4);
}

#[test]
fn the_journal_filters_by_run_level_and_step() {
    let b = bench();
    let journal = Journal::new(b.database.clone());
    let by_run = JournalFilter {
        run: Some(&b.second),
        ..filter()
    };
    let errors = JournalFilter {
        level: Some("error"),
        ..filter()
    };
    let claims = JournalFilter {
        step: Some("claim"),
        ..filter()
    };

    let page = JournalPage::Newest(10);
    assert_eq!(
        messages(&journal.events(&by_run, page).expect("reads")),
        ["failedItem; err=rpc"]
    );
    assert_eq!(journal.count(&errors).expect("counts"), 2);
    assert_eq!(
        messages(&journal.events(&claims, page).expect("reads")),
        ["itemDone", "failedItem; err=rpc"]
    );
}

#[test]
fn pages_go_by_place_in_either_direction() {
    let b = bench();
    let journal = Journal::new(b.database.clone());
    let all = journal
        .events(&filter(), JournalPage::Newest(10))
        .expect("reads");
    let seq = |i: usize| all[i].seq;

    let newest = journal
        .events(&filter(), JournalPage::Newest(2))
        .expect("reads");
    let oldest = journal
        .events(&filter(), JournalPage::Oldest(2))
        .expect("reads");
    let before = journal
        .events(&filter(), JournalPage::Before(seq(2), 10))
        .expect("reads");
    let after = journal
        .events(&filter(), JournalPage::After(seq(1), 1))
        .expect("reads");

    assert_eq!(
        messages(&newest),
        ["failedItem; err=rpc", "failedItem; err=gas"]
    );
    assert_eq!(messages(&oldest), ["start; limit=800", "itemDone"]);
    assert_eq!(messages(&before), ["start; limit=800", "itemDone"]);
    assert_eq!(messages(&after), ["failedItem; err=rpc"]);
}

#[test]
fn a_limit_other_than_the_spend_limit_is_not_a_journal_line() {
    let b = bench();
    let keys = ["limitReached"];
    line(
        &b.database,
        &b.first,
        ("error", "limit", "limitReached; limit=spend; spent=8"),
    );
    line(
        &b.database,
        &b.first,
        ("error", "limit", "limitReached; limit=actions"),
    );
    let journal = Journal::new(b.database.clone());
    let only = JournalFilter {
        keys: &keys,
        ..filter()
    };

    let rows = journal
        .events(&only, JournalPage::Newest(10))
        .expect("reads");

    assert_eq!(messages(&rows), ["limitReached; limit=spend; spent=8"]);
}

#[test]
fn unread_errors_are_those_after_the_place_seen() {
    let b = bench();
    let journal = Journal::new(b.database.clone());
    let all = journal
        .events(&filter(), JournalPage::Newest(10))
        .expect("reads");

    assert_eq!(journal.unread(&filter(), 0).expect("counts"), 2);
    assert_eq!(journal.unread(&filter(), all[2].seq).expect("counts"), 1);
    let by_run = JournalFilter {
        run: Some(&b.second),
        ..filter()
    };
    assert_eq!(journal.unread(&by_run, 0).expect("counts"), 1);
}

#[test]
fn the_filters_offer_runs_with_lines_newest_first_and_their_steps() {
    let b = bench();
    let journal = Journal::new(b.database.clone());

    let runs = journal.runs(&SHOWN).expect("reads");
    let steps = journal.steps(&SHOWN).expect("reads");

    let ids: Vec<&str> = runs.iter().map(|run| run.id.as_str()).collect();
    assert_eq!(ids, [b.second.as_str(), b.first.as_str()]);
    assert_eq!(steps, ["claim", "daily", "run"]);
}
