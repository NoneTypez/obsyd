//! The page of one plugin (PL05, ADR 0085): the projects that use it — by a task bound to it or by a run of it — and
//! its newest runs; the list counts the same projects.

use super::test_support::memory_database;
use super::{Database, PluginInstall, Plugins, ProjectTasks, RunStatus};

const HASH: &str = "dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd";

fn installed(database: &Database, key: &str) -> String {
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

fn project(database: &Database, name: &str, status: &str) -> String {
    let id = super::new_id();
    database
        .with(|conn| {
            conn.execute(
                "INSERT INTO projects (id, name, status) VALUES (?1, ?2, ?3)",
                (&id, name, status),
            )?;
            Ok(())
        })
        .expect("adds a project");
    id
}

struct Run<'a> {
    project: Option<&'a str>,
    plugin: &'a str,
    status: &'a str,
    started: Option<&'a str>,
    created: &'a str,
    done: u32,
    max: Option<u32>,
}

fn run(database: &Database, run: &Run<'_>) -> String {
    let id = super::new_id();
    database
        .with(|conn| {
            conn.execute(
                "INSERT INTO runs (id, project_id, plugin_id, plugin_hash, status, started_at, created_at, \
                 actions_done, max_actions) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                rusqlite::params![
                    id,
                    run.project,
                    run.plugin,
                    HASH,
                    run.status,
                    run.started,
                    run.created,
                    run.done,
                    run.max
                ],
            )?;
            Ok(())
        })
        .expect("adds a run");
    id
}

fn plain<'a>(plugin: &'a str, created: &'a str) -> Run<'a> {
    Run {
        project: None,
        plugin,
        status: "done",
        started: None,
        created,
        done: 0,
        max: None,
    }
}

#[test]
fn a_project_uses_a_plugin_by_its_tasks_or_by_a_run_of_it() {
    let database = memory_database();
    let claim = installed(&database, "claim");
    let other = installed(&database, "other");
    let nebula = project(&database, "Nebula L2", "claim");
    let lumen = project(&database, "Lumen Staking", "ended");
    let aster = project(&database, "Aster Vault", "new");
    let tasks = ProjectTasks::new(database.clone());
    tasks.add(&nebula, "Check", Some(&claim)).expect("adds");
    tasks.add(&nebula, "Discord", None).expect("adds");
    tasks
        .add(&nebula, "Claim tokens", Some(&claim))
        .expect("adds");
    tasks.add(&aster, "Fill in", Some(&other)).expect("adds");
    let with_run = Run {
        project: Some(&lumen),
        ..plain(&claim, "2026-11-09T12:40:00.000Z")
    };
    run(&database, &with_run);
    run(&database, &with_run);
    let detail = Plugins::new(database).detail(&claim).expect("reads");
    let used: Vec<(&str, &str, Vec<&str>)> = detail
        .uses
        .iter()
        .map(|used| {
            let labels = used.tasks.iter().map(String::as_str).collect();
            (used.name.as_str(), used.status.as_str(), labels)
        })
        .collect();
    assert_eq!(
        used,
        [
            ("Nebula L2", "claim", vec!["Check", "Claim tokens"]),
            ("Lumen Staking", "ended", vec![]),
        ]
    );
    assert_eq!(detail.uses[0].project_id, nebula);
}

#[test]
fn the_list_counts_the_projects_of_tasks_and_of_runs_once_each() {
    let database = memory_database();
    let claim = installed(&database, "claim");
    let nebula = project(&database, "Nebula L2", "claim");
    let lumen = project(&database, "Lumen Staking", "ended");
    ProjectTasks::new(database.clone())
        .add(&nebula, "Claim", Some(&claim))
        .expect("adds");
    for project in [&nebula, &lumen] {
        let with_project = Run {
            project: Some(project),
            ..plain(&claim, "2026-11-09T12:40:00.000Z")
        };
        run(&database, &with_project);
    }
    run(&database, &plain(&claim, "2026-11-09T12:40:00.000Z"));
    let overview = Plugins::new(database).overview().expect("reads");
    assert_eq!(overview[0].used_in, 2);
}

#[test]
fn the_page_has_the_five_newest_runs_of_the_plugin() {
    let database = memory_database();
    let claim = installed(&database, "claim");
    let other = installed(&database, "other");
    let nebula = project(&database, "Nebula L2", "claim");
    for day in 1..=6 {
        let created = format!("2026-11-0{day}T10:00:00.000Z");
        run(&database, &plain(&claim, &created));
    }
    run(&database, &plain(&other, "2026-11-20T10:00:00.000Z"));
    let newest = Run {
        project: Some(&nebula),
        status: "running",
        started: Some("2026-11-13T17:06:00.000Z"),
        done: 62,
        max: Some(100),
        ..plain(&claim, "2026-11-13T17:05:00.000Z")
    };
    let id = run(&database, &newest);
    let detail = Plugins::new(database).detail(&claim).expect("reads");
    assert_eq!(detail.runs.len(), 5);
    let first = &detail.runs[0];
    assert_eq!(first.id, id);
    assert_eq!(first.project.as_deref(), Some("Nebula L2"));
    assert_eq!(first.started_at, "2026-11-13T17:06:00.000Z");
    assert_eq!(first.status, RunStatus::Running);
    assert_eq!((first.actions_done, first.max_actions), (62, Some(100)));
    let times: Vec<&str> = detail.runs[1..]
        .iter()
        .map(|r| r.started_at.as_str())
        .collect();
    assert_eq!(
        times,
        [
            "2026-11-06T10:00:00.000Z",
            "2026-11-05T10:00:00.000Z",
            "2026-11-04T10:00:00.000Z",
            "2026-11-03T10:00:00.000Z",
        ]
    );
    assert!(detail.runs[1].project.is_none());
}

#[test]
fn an_unused_plugin_has_an_empty_page_and_an_unknown_one_is_not_found() {
    let database = memory_database();
    let probe = installed(&database, "probe");
    let plugins = Plugins::new(database);
    let detail = plugins.detail(&probe).expect("reads");
    assert!(detail.uses.is_empty() && detail.runs.is_empty());
    let unknown = plugins.detail("00000000-0000-0000-0000-000000000000");
    assert!(matches!(unknown, Err(super::DbError::NotFound)));
}
