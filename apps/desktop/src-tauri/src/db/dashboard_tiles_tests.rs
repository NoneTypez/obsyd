//! The statistics and the To Do list of the dashboard (B04, ADR 0106).

use super::test_support::memory_database;
use super::{DashboardTiles, Database, TODO_TASKS, new_id};

const NOW: &str = "2026-11-19T12:00:00Z";

fn sql(database: &Database, statement: &str) {
    database
        .with(|conn| Ok(conn.execute_batch(statement)?))
        .expect("runs the statement");
}

fn profile(database: &Database, label: &str) -> String {
    let id = new_id();
    sql(
        database,
        &format!("INSERT INTO profiles (id, label) VALUES ('{id}', '{label}')"),
    );
    id
}

fn project(database: &Database, name: &str, status: &str, created: &str) -> String {
    let id = new_id();
    sql(
        database,
        &format!(
            "INSERT INTO projects (id, name, status, created_at) VALUES ('{id}', '{name}', '{status}', '{created}')"
        ),
    );
    id
}

fn task(database: &Database, project: &str, label: &str, order: u32) -> String {
    let id = new_id();
    sql(
        database,
        &format!(
            "INSERT INTO project_tasks (id, project_id, label, order_index) VALUES ('{id}', '{project}', '{label}', {order})"
        ),
    );
    id
}

fn mark(database: &Database, project: &str, task: &str, profile: &str) {
    let id = new_id();
    sql(
        database,
        &format!(
            "INSERT INTO task_completions (id, project_id, task_id, profile_id, completed_at) \
             VALUES ('{id}', '{project}', '{task}', '{profile}', '2026-11-18T10:00:00Z')"
        ),
    );
}

fn run(database: &Database, project: Option<&str>, status: &str, finished: Option<&str>) {
    let id = new_id();
    let project = project.map_or("NULL".to_owned(), |p| format!("'{p}'"));
    let finished = finished.map_or("NULL".to_owned(), |f| format!("'{f}'"));
    sql(
        database,
        &format!(
            "INSERT INTO runs (id, project_id, status, finished_at) VALUES ('{id}', {project}, '{status}', {finished})"
        ),
    );
}

fn wallet(database: &Database, chain: &str, n: u32) {
    let id = new_id();
    sql(
        database,
        &format!(
            "INSERT INTO secrets (kind, nonce, ciphertext) VALUES (1, zeroblob(12), zeroblob(48)); \
             INSERT INTO wallets (id, chain_key, address, secret_id, origin, label) \
             VALUES ('{id}', '{chain}', 'addr-{n}', last_insert_rowid(), 'generated', 'W{n}')"
        ),
    );
}

#[test]
fn an_empty_vault_counts_nothing() {
    let tiles = DashboardTiles::new(memory_database())
        .read(NOW)
        .expect("reads");
    assert_eq!(tiles.stats.profiles, 0);
    assert_eq!(tiles.stats.networks, 0);
    assert_eq!(tiles.stats.exchange_accounts, 0);
    assert_eq!(tiles.stats.runs_done, 0);
    assert_eq!(tiles.stats.runs_with_errors, 0);
    assert!(tiles.todo.is_empty());
}

#[test]
fn counts_profiles_network_families_and_every_exchange_account() {
    let database = memory_database();
    profile(&database, "Farm 001");
    profile(&database, "Farm 002");
    wallet(&database, "evm", 1);
    wallet(&database, "evm", 2);
    wallet(&database, "bitcoin", 3);
    let main = new_id();
    let sub = new_id();
    sql(
        &database,
        &format!(
            "INSERT INTO exchange_accounts (id, exchange, kind, label) VALUES ('{main}', 'binance', 'main', 'Main'); \
             INSERT INTO exchange_accounts (id, exchange, kind, parent_id, label, external_id) \
             VALUES ('{sub}', 'binance', 'sub', '{main}', 'Sub', '42')"
        ),
    );
    let stats = DashboardTiles::new(database)
        .read(NOW)
        .expect("reads")
        .stats;
    assert_eq!(stats.profiles, 2);
    assert_eq!(stats.networks, 2, "two families: evm and bitcoin");
    assert_eq!(stats.exchange_accounts, 2, "a sub-account counts too");
}

#[test]
fn counts_project_runs_that_ended_in_the_last_seven_days() {
    let database = memory_database();
    let p = project(&database, "Nebula", "active", "2026-11-01T00:00:00Z");
    run(&database, Some(&p), "done", Some("2026-11-19T11:00:00Z"));
    run(&database, Some(&p), "done", Some("2026-11-12T12:00:01Z"));
    run(&database, Some(&p), "done", Some("2026-11-12T11:59:59Z"));
    run(
        &database,
        Some(&p),
        "done_errors",
        Some("2026-11-18T00:00:00Z"),
    );
    run(&database, Some(&p), "failed", Some("2026-11-17T00:00:00Z"));
    run(
        &database,
        Some(&p),
        "interrupted",
        Some("2026-11-16T00:00:00Z"),
    );
    run(&database, Some(&p), "stopped", Some("2026-11-16T00:00:00Z"));
    run(&database, Some(&p), "limit", Some("2026-11-16T00:00:00Z"));
    run(&database, Some(&p), "running", None);
    run(&database, None, "done", Some("2026-11-19T11:00:00Z"));
    run(&database, None, "failed", Some("2026-11-19T11:00:00Z"));
    let stats = DashboardTiles::new(database)
        .read(NOW)
        .expect("reads")
        .stats;
    assert_eq!(stats.runs_done, 2, "within seven days, projects only");
    assert_eq!(stats.runs_with_errors, 3);
}

#[test]
fn lists_unfinished_tasks_of_projects_that_go_on() {
    let database = memory_database();
    let a = profile(&database, "Farm 001");
    let b = profile(&database, "Farm 002");
    let old = project(&database, "Helix Lend", "active", "2026-11-01T00:00:00Z");
    let new = project(&database, "Orbit Bridge", "new", "2026-11-10T00:00:00Z");
    let ended = project(&database, "Kite DEX", "ended", "2026-11-15T00:00:00Z");
    let check_in = task(&database, &old, "Daily check-in", 0);
    let all_done = task(&database, &old, "Bridge", 1);
    let swap = task(&database, &new, "Swap", 0);
    let mint = task(&database, &new, "Mint", 1);
    task(&database, &ended, "Vote", 0);
    mark(&database, &old, &check_in, &a);
    mark(&database, &old, &all_done, &a);
    mark(&database, &old, &all_done, &b);
    let todo = DashboardTiles::new(database).read(NOW).expect("reads").todo;
    let seen: Vec<(&str, &str, u32, u32)> = todo
        .iter()
        .map(|t| (t.task.as_str(), t.project.as_str(), t.left, t.total))
        .collect();
    // The project marked last (Helix Lend, a mark on 18 Nov) is newer than Orbit Bridge (created 10 Nov).
    assert_eq!(
        seen,
        vec![
            ("Daily check-in", "Helix Lend", 1, 2),
            ("Swap", "Orbit Bridge", 2, 2),
            ("Mint", "Orbit Bridge", 2, 2),
        ]
    );
    assert_eq!(todo[0].task_id, check_in);
    assert_eq!(todo[0].project_id, old);
    assert_eq!(todo[2].task_id, mint);
    assert_eq!(todo[1].task_id, swap);
}

#[test]
fn without_profiles_there_is_nothing_to_do() {
    let database = memory_database();
    let p = project(&database, "Helix Lend", "active", "2026-11-01T00:00:00Z");
    task(&database, &p, "Daily check-in", 0);
    let todo = DashboardTiles::new(database).read(NOW).expect("reads").todo;
    assert!(todo.is_empty());
}

#[test]
fn keeps_at_most_the_todo_limit() {
    let database = memory_database();
    profile(&database, "Farm 001");
    let p = project(&database, "Helix Lend", "active", "2026-11-01T00:00:00Z");
    let count = u32::try_from(TODO_TASKS).expect("fits") + 5;
    for n in 0..count {
        task(&database, &p, &format!("Task {n}"), n);
    }
    let todo = DashboardTiles::new(database).read(NOW).expect("reads").todo;
    assert_eq!(todo.len(), TODO_TASKS);
    assert_eq!(todo[0].task, "Task 0");
}
