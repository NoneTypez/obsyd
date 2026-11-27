//! The plugins of the window (PL04, ADR 0083): where each plugin is used (projects with a task bound to it), whether
//! a going run holds it, and its removal — tasks and past runs stay, without the plugin.

use super::test_support::{add_project, memory_database};
use super::{Database, PluginInstall, Plugins, ProjectTasks};

const HASH: &str = "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc";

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

fn run_of(database: &Database, plugin: &str, status: &str) -> String {
    let id = super::new_id();
    database
        .with(|conn| {
            conn.execute(
                "INSERT INTO runs (id, plugin_id, plugin_hash, status) VALUES (?1, ?2, ?3, ?4)",
                (&id, plugin, HASH, status),
            )?;
            Ok(())
        })
        .expect("adds a run");
    id
}

fn plugin_of_run(database: &Database, run: &str) -> Option<String> {
    database
        .with(|conn| {
            Ok(
                conn.query_row("SELECT plugin_id FROM runs WHERE id = ?1", [run], |row| {
                    row.get(0)
                })?,
            )
        })
        .expect("reads the run")
}

#[test]
fn the_overview_counts_the_projects_whose_tasks_use_a_plugin() {
    let database = memory_database();
    let used = installed(&database, "claim");
    installed(&database, "probe");
    let tasks = ProjectTasks::new(database.clone());
    let (first, second) = (add_project(&database), add_project(&database));
    tasks.add(&first, "Check", Some(&used)).expect("adds");
    tasks.add(&first, "Claim", Some(&used)).expect("adds");
    tasks.add(&second, "Claim", Some(&used)).expect("adds");
    tasks.add(&second, "Discord", None).expect("adds");
    let overview = Plugins::new(database).overview().expect("reads");
    let counts: Vec<(&str, u32)> = overview
        .iter()
        .map(|row| (row.plugin.key.as_str(), row.used_in))
        .collect();
    assert_eq!(counts, [("claim", 2), ("probe", 0)]);
}

#[test]
fn a_running_or_paused_run_holds_a_plugin_and_an_ended_one_does_not() {
    let database = memory_database();
    let plugin = installed(&database, "claim");
    let plugins = Plugins::new(database.clone());
    assert!(!plugins.held_by_run(&plugin).expect("reads"));
    run_of(&database, &plugin, "done");
    run_of(&database, &plugin, "interrupted");
    assert!(!plugins.held_by_run(&plugin).expect("reads"));
    for status in ["running", "paused"] {
        let other = installed(&database, status);
        run_of(&database, &other, status);
        assert!(plugins.held_by_run(&other).expect("reads"), "{status}");
    }
}

#[test]
fn removing_a_plugin_keeps_its_tasks_and_past_runs_without_it() {
    let database = memory_database();
    let plugin = installed(&database, "claim");
    let project = add_project(&database);
    let tasks = ProjectTasks::new(database.clone());
    tasks.add(&project, "Claim", Some(&plugin)).expect("adds");
    tasks.add(&project, "Check", Some(&plugin)).expect("adds");
    let run = run_of(&database, &plugin, "done");
    let plugins = Plugins::new(database.clone());
    assert_eq!(plugins.remove(&plugin).expect("removes"), 2);
    assert!(plugins.list().expect("lists").is_empty());
    let left = tasks.list(&project).expect("lists");
    assert_eq!(left.len(), 2);
    assert!(left.iter().all(|task| task.plugin.is_none()));
    assert_eq!(plugin_of_run(&database, &run), None);
}

#[test]
fn removing_an_unknown_plugin_is_not_found() {
    let plugins = Plugins::new(memory_database());
    assert!(
        plugins
            .remove("00000000-0000-0000-0000-000000000000")
            .is_err()
    );
}
