//! The run card (RN04, ADR 0089): the names of a run of a project, its targets named by their profile (or the
//! wallet's label, or its address for a pool wallet) and its log read by pages of the order lines were written.

use super::test_support::{add_project, add_secret, memory_database};
use super::{Database, EventRow, LogPage, NewRun, NewWallet, Runs, WalletOrigin, Wallets};

fn profile(database: &Database, label: &str) -> String {
    let id = super::new_id();
    database
        .with(|conn| {
            conn.execute(
                "INSERT INTO profiles (id, label) VALUES (?1, ?2)",
                (&id, label),
            )?;
            Ok(())
        })
        .expect("adds a profile");
    id
}

fn wallet(database: &Database, profile: Option<&str>, label: &str, at: u8) -> String {
    Wallets::new(database.clone())
        .insert(NewWallet {
            profile_id: profile.map(str::to_owned),
            chain_key: "evm".to_owned(),
            address: format!("0x{}", format!("{at:02x}").repeat(20)),
            secret_id: add_secret(database),
            origin: WalletOrigin::Imported,
            label: label.to_owned(),
        })
        .expect("adds a wallet")
}

fn run(database: &Database, project: Option<String>, wallets: &[String]) -> String {
    let id = super::new_id();
    Runs::new(database.clone())
        .create(&NewRun {
            id: id.clone(),
            project_id: project,
            max_usd: ("800".to_owned(), 0),
            max_actions: 150,
            deadline: "2026-11-13T22:00:00Z".to_owned(),
            approved_at: "2026-11-13T16:00:00Z".to_owned(),
            wallet_ids: wallets.to_vec(),
            allow: Vec::new(),
            retry_of: None,
            plugin: None,
        })
        .expect("creates");
    id
}

fn line(database: &Database, run: &str, item: Option<&str>, n: u32) {
    let row = EventRow {
        item: item.map(str::to_owned),
        ts: "2026-11-13T16:00:00Z".to_owned(),
        level: "info",
        step: "run".to_owned(),
        message: format!("start; n={n}"),
        attempt: None,
    };
    Runs::new(database.clone())
        .event(run, &row)
        .expect("writes");
}

#[test]
fn a_run_of_a_project_has_its_names_and_another_has_none() {
    let database = memory_database();
    let project = add_project(&database);
    let w = wallet(&database, None, "", 1);
    let with = run(&database, Some(project), std::slice::from_ref(&w));
    let without = run(&database, None, &[w]);
    let runs = Runs::new(database);

    let label = runs.label(&with).expect("reads").expect("a label");
    assert_eq!(label.project, "Fictional project");
    assert_eq!(label.plugin, None);
    assert_eq!(runs.label(&without).expect("reads"), None);
}

#[test]
fn a_target_is_named_by_its_profile_then_its_label_then_its_address() {
    let database = memory_database();
    let farm = profile(&database, "Farm 014");
    let wallets = [
        wallet(&database, Some(&farm), "ignored", 1),
        wallet(&database, None, "Pool one", 2),
        wallet(&database, None, "", 3),
    ];
    let id = run(&database, Some(add_project(&database)), &wallets);

    let names: Vec<String> = Runs::new(database)
        .targets(&id)
        .expect("reads")
        .into_iter()
        .map(|target| target.name)
        .collect();

    assert_eq!(
        names,
        ["Farm 014", "Pool one", &format!("0x{}", "03".repeat(20))]
    );
}

#[test]
fn the_log_reads_the_newest_page_then_older_and_newer_lines() {
    let database = memory_database();
    let farm = profile(&database, "Farm 014");
    let w = wallet(&database, Some(&farm), "", 1);
    let id = run(&database, Some(add_project(&database)), &[w]);
    let runs = Runs::new(database.clone());
    let item = runs.items(&id).expect("items")[0].id.clone();
    for n in 0..5 {
        line(&database, &id, (n == 4).then_some(item.as_str()), n);
    }
    let text = |rows: &[super::LogRow]| -> Vec<String> {
        rows.iter().map(|row| row.message.clone()).collect()
    };

    let newest = runs.log_page(&id, LogPage::newest(2)).expect("reads");
    assert_eq!(text(&newest), ["start; n=3", "start; n=4"]);
    assert_eq!(newest[1].target.as_deref(), Some("Farm 014"));
    assert_eq!(newest[0].target, None);

    let older = runs
        .log_page(&id, LogPage::before(newest[0].seq, 2))
        .expect("reads");
    assert_eq!(text(&older), ["start; n=1", "start; n=2"]);

    let newer = runs
        .log_page(&id, LogPage::after(older[0].seq, 10))
        .expect("reads");
    assert_eq!(text(&newer), ["start; n=2", "start; n=3", "start; n=4"]);
}
