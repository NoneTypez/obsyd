//! The runs list (RN02, ADR 0086): the runs of projects, newest first, with the names, the exact tally against
//! the limits and the times; runs without a project (a transfer, a batch, exchange runs) are not in it.

use super::test_support::memory_database;
use super::{Database, PluginInstall, Plugins, RunStatus, Runs};

const HASH: &str = "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";

fn plugin(database: &Database, key: &str) -> String {
    Plugins::new(database.clone())
        .install(&PluginInstall {
            key: key.to_owned(),
            name: key.to_owned(),
            version: "1.0.0".to_owned(),
            code_hash: HASH.to_owned(),
            manifest: format!("{{\"id\":\"{key}\"}}"),
        })
        .expect("installs")
        .id
}

fn project(database: &Database, name: &str) -> String {
    let id = super::new_id();
    database
        .with(|conn| {
            conn.execute(
                "INSERT INTO projects (id, name, status) VALUES (?1, ?2, 'active')",
                (&id, name),
            )?;
            Ok(())
        })
        .expect("adds a project");
    id
}

struct Row<'a> {
    project: Option<&'a str>,
    plugin: Option<&'a str>,
    status: &'a str,
    started: Option<&'a str>,
    finished: Option<&'a str>,
    created: &'a str,
}

fn insert(database: &Database, row: &Row<'_>) -> String {
    let id = super::new_id();
    database
        .with(|conn| {
            conn.execute(
                "INSERT INTO runs (id, project_id, plugin_id, plugin_hash, status, started_at, finished_at, \
                 created_at, actions_done, max_actions, spent_usd_raw, spent_usd_decimals, max_usd_raw, \
                 max_usd_decimals, deadline) \
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 62, 100, '41237', 2, '800', 0, '2026-11-13T22:00:00Z')",
                rusqlite::params![
                    id,
                    row.project,
                    row.plugin,
                    row.plugin.map(|_| HASH),
                    row.status,
                    row.started,
                    row.finished,
                    row.created,
                ],
            )?;
            Ok(())
        })
        .expect("adds a run");
    id
}

fn row<'a>(project: Option<&'a str>, plugin: Option<&'a str>, started: &'a str) -> Row<'a> {
    Row {
        project,
        plugin,
        status: "done",
        started: Some(started),
        finished: None,
        created: started,
    }
}

#[test]
fn lists_the_runs_of_projects_newest_first_with_names() {
    let database = memory_database();
    let claim = plugin(&database, "claim");
    let nebula = project(&database, "Nebula L2");
    let older = insert(
        &database,
        &row(Some(&nebula), Some(&claim), "2026-11-12T08:00:00Z"),
    );
    let newer = insert(
        &database,
        &row(Some(&nebula), Some(&claim), "2026-11-13T09:05:00Z"),
    );
    insert(&database, &row(None, None, "2026-11-13T10:00:00Z"));

    let runs = Runs::new(database).overview().expect("reads");

    let ids: Vec<&str> = runs.iter().map(|run| run.id.as_str()).collect();
    assert_eq!(ids, [newer.as_str(), older.as_str()]);
    assert_eq!(runs[0].project, "Nebula L2");
    assert_eq!(runs[0].plugin.as_deref(), Some("claim"));
}

#[test]
fn reads_the_exact_tally_limits_and_times() {
    let database = memory_database();
    let claim = plugin(&database, "claim");
    let nebula = project(&database, "Nebula L2");
    insert(
        &database,
        &Row {
            status: "done_errors",
            finished: Some("2026-11-13T12:00:00Z"),
            ..row(Some(&nebula), Some(&claim), "2026-11-13T09:05:00Z")
        },
    );

    let run = &Runs::new(database).overview().expect("reads")[0];

    assert_eq!(run.status, RunStatus::DoneErrors);
    assert_eq!((run.actions_done, run.max_actions), (62, Some(100)));
    assert_eq!(run.spent, Some(("41237".to_owned(), 2)));
    assert_eq!(run.max_usd, Some(("800".to_owned(), 0)));
    assert_eq!(run.started_at, "2026-11-13T09:05:00Z");
    assert_eq!(run.finished_at.as_deref(), Some("2026-11-13T12:00:00Z"));
    assert_eq!(run.deadline.as_deref(), Some("2026-11-13T22:00:00Z"));
    assert_eq!(run.targets, super::RunTargets::default());
}

#[test]
fn counts_the_targets_the_failed_and_the_not_started() {
    let database = memory_database();
    let nebula = project(&database, "Nebula L2");
    let run = insert(&database, &row(Some(&nebula), None, "2026-11-13T09:05:00Z"));
    let profile = super::new_id();
    database
        .with(|conn| {
            conn.execute(
                "INSERT INTO profiles (id, label) VALUES (?1, 'Farm 001')",
                [&profile],
            )?;
            Ok(())
        })
        .expect("adds a profile");
    for status in ["done", "failed", "failed", "stopped", "queued"] {
        database
            .with(|conn| {
                conn.execute(
                    "INSERT INTO run_items (id, run_id, profile_id, status) VALUES (?1, ?2, ?3, ?4)",
                    (super::new_id(), &run, &profile, status),
                )?;
                Ok(())
            })
            .expect("adds an item");
    }

    let targets = Runs::new(database).overview().expect("reads")[0].targets;

    assert_eq!(
        targets,
        super::RunTargets {
            total: 5,
            failed: 2,
            stopped: 1
        }
    );
}

#[test]
fn a_run_not_started_reads_its_creation_and_a_deleted_plugin_no_name() {
    let database = memory_database();
    let nebula = project(&database, "Nebula L2");
    insert(
        &database,
        &Row {
            started: None,
            ..row(Some(&nebula), None, "2026-11-13T09:05:00Z")
        },
    );

    let run = &Runs::new(database).overview().expect("reads")[0];

    assert_eq!(run.started_at, "2026-11-13T09:05:00Z");
    assert_eq!(run.plugin, None);
}
