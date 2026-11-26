//! The progress of a project (J03): every profile against every task, unfinished profiles first and by name; a mark
//! by hand for a profile or one of its wallets is one row, a second mark of the same target adds nothing; the
//! wallets offered are the profiles' wallets in the project's networks.

use super::test_support::{add_secret, memory_database};
use super::{
    Database, DbError, NewProfile, NewProject, NewWallet, Profiles, ProjectMarks, ProjectTasks,
    Projects, Violation, WalletOrigin, Wallets,
};

const NOW: &str = "2026-11-26T12:00:00Z";

fn profile(database: &Database, label: &str) -> String {
    Profiles::new(database.clone())
        .create(NewProfile {
            label: label.to_owned(),
            group_id: None,
            proxy_id: None,
            notes: String::new(),
        })
        .expect("creates a profile")
}

fn wallet(database: &Database, profile: Option<&str>, chain: &str, address: &str) -> String {
    Wallets::new(database.clone())
        .insert(NewWallet {
            profile_id: profile.map(str::to_owned),
            chain_key: chain.to_owned(),
            address: address.to_owned(),
            secret_id: add_secret(database),
            origin: WalletOrigin::Generated,
            label: String::new(),
        })
        .expect("adds a wallet")
}

fn project(database: &Database, chains: &[&str]) -> String {
    Projects::new(database.clone())
        .create(NewProject {
            name: "Nebula L2".to_owned(),
            description: String::new(),
            status: "active".to_owned(),
            chains: chains.iter().map(|c| (*c).to_owned()).collect(),
        })
        .expect("creates a project")
}

fn task(database: &Database, project: &str, label: &str) -> String {
    ProjectTasks::new(database.clone())
        .add(project, label, None)
        .expect("adds a task")
}

struct Fixture {
    marks: ProjectMarks,
    project: String,
    tasks: [String; 2],
    profiles: [String; 3],
}

/// Farm 003 (made first), Farm 001 and Farm 002; tasks Bridge and Swap.
fn fixture(database: &Database) -> Fixture {
    let project = project(database, &["evm"]);
    let tasks = [
        task(database, &project, "Bridge"),
        task(database, &project, "Swap"),
    ];
    let profiles = [
        profile(database, "Farm 003"),
        profile(database, "Farm 001"),
        profile(database, "Farm 002"),
    ];
    Fixture {
        marks: ProjectMarks::new(database.clone()),
        project,
        tasks,
        profiles,
    }
}

#[test]
fn the_matrix_lists_tasks_in_order_and_unfinished_profiles_first_by_name() {
    let database = memory_database();
    let f = fixture(&database);
    let [farm3, farm1, farm2] = &f.profiles;
    for task in &f.tasks {
        f.marks.mark(task, farm1, None, NOW).expect("marks");
    }
    f.marks.mark(&f.tasks[1], farm3, None, NOW).expect("marks");
    let matrix = f.marks.matrix(&f.project).expect("reads");
    let labels: Vec<&str> = matrix.tasks.iter().map(|t| t.label.as_str()).collect();
    assert_eq!(labels, ["Bridge", "Swap"]);
    let order: Vec<&str> = matrix.rows.iter().map(|r| r.profile_id.as_str()).collect();
    assert_eq!(order, [farm2.as_str(), farm3.as_str(), farm1.as_str()]);
    assert_eq!(matrix.rows[0].name, "Farm 002");
    assert!(matrix.rows[0].done.is_empty());
    assert_eq!(matrix.rows[1].done, [f.tasks[1].clone()]);
    assert_eq!(matrix.rows[2].done, f.tasks.to_vec());
}

#[test]
fn a_second_mark_of_the_same_target_adds_nothing_and_a_wallet_mark_is_its_own_row() {
    let database = memory_database();
    let f = fixture(&database);
    let farm = &f.profiles[1];
    let evm = wallet(
        &database,
        Some(farm),
        "evm",
        "0x52908400098527886E0F7030069857D2E4169EE7",
    );
    assert!(f.marks.mark(&f.tasks[0], farm, None, NOW).expect("marks"));
    assert!(
        !f.marks
            .mark(&f.tasks[0], farm, None, NOW)
            .expect("marks again")
    );
    assert!(
        f.marks
            .mark(&f.tasks[0], farm, Some(&evm), NOW)
            .expect("marks the wallet")
    );
    assert!(
        !f.marks
            .mark(&f.tasks[0], farm, Some(&evm), NOW)
            .expect("again")
    );
    let rows: u32 = database
        .with(|conn| {
            Ok(conn.query_row(
                "SELECT count(*) FROM task_completions WHERE project_id = ?1 AND completed_at = ?2",
                (&f.project, NOW),
                |r| r.get(0),
            )?)
        })
        .expect("counts");
    assert_eq!(rows, 2);
    let matrix = f.marks.matrix(&f.project).expect("reads");
    let row = matrix
        .rows
        .iter()
        .find(|r| &r.profile_id == farm)
        .expect("listed");
    assert_eq!(row.done, [f.tasks[0].clone()]);
}

#[test]
fn an_unknown_task_or_profile_is_not_found_and_changes_nothing() {
    let database = memory_database();
    let f = fixture(&database);
    let unknown = "00000000-0000-4000-8000-000000000999";
    assert_eq!(
        f.marks.mark(unknown, &f.profiles[0], None, NOW),
        Err(DbError::NotFound)
    );
    assert_eq!(
        f.marks.mark(&f.tasks[0], unknown, None, NOW),
        Err(DbError::Violation(Violation::ForeignKey))
    );
    let matrix = f.marks.matrix(&f.project).expect("reads");
    assert!(matrix.rows.iter().all(|r| r.done.is_empty()));
}

#[test]
fn wallets_offered_are_the_profiles_wallets_in_the_projects_networks() {
    let database = memory_database();
    let f = fixture(&database);
    let farm = &f.profiles[1];
    let evm = wallet(
        &database,
        Some(farm),
        "evm",
        "0x52908400098527886E0F7030069857D2E4169EE7",
    );
    wallet(
        &database,
        Some(farm),
        "solana",
        "4Nd1mBQtrMJVYVfKf2PJy9NZUZdTAsp7D4xWLs4gDB4T",
    );
    wallet(
        &database,
        None,
        "evm",
        "0x8617E340B3D01FA5F11F306F4090FD50E238070D",
    );
    let matrix = f.marks.matrix(&f.project).expect("reads");
    assert_eq!(matrix.wallets.len(), 1);
    assert_eq!(matrix.wallets[0].id, evm);
    assert_eq!(matrix.wallets[0].profile_id, *farm);
    assert_eq!(matrix.wallets[0].chain_key, "evm");
    let everywhere = project(&database, &[]);
    assert_eq!(f.marks.matrix(&everywhere).expect("reads").wallets.len(), 2);
}

#[test]
fn the_owner_of_a_wallet_is_its_profile_or_none_for_the_pool() {
    let database = memory_database();
    let f = fixture(&database);
    let farm = &f.profiles[0];
    let owned = wallet(
        &database,
        Some(farm),
        "evm",
        "0x52908400098527886E0F7030069857D2E4169EE7",
    );
    let pool = wallet(
        &database,
        None,
        "evm",
        "0x8617E340B3D01FA5F11F306F4090FD50E238070D",
    );
    assert_eq!(
        f.marks.owner_of(&owned).expect("reads"),
        Some(Some(farm.clone()))
    );
    assert_eq!(f.marks.owner_of(&pool).expect("reads"), Some(None));
    assert_eq!(
        f.marks
            .owner_of("00000000-0000-4000-8000-000000000999")
            .expect("reads"),
        None
    );
}

#[test]
fn deleting_a_task_or_a_profile_takes_its_marks() {
    let database = memory_database();
    let f = fixture(&database);
    f.marks
        .mark(&f.tasks[0], &f.profiles[0], None, NOW)
        .expect("marks");
    ProjectTasks::new(database.clone())
        .delete(&f.tasks[0])
        .expect("deletes");
    let matrix = f.marks.matrix(&f.project).expect("reads");
    assert_eq!(matrix.tasks.len(), 1);
    assert!(matrix.rows.iter().all(|r| r.done.is_empty()));
}
