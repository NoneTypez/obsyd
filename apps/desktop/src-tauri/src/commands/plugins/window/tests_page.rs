//! The page of one plugin (PL05, ADR 0085): the entry of its manifest, the projects that use it with their status and
//! bound tasks, and its newest runs with their status and signatures against the limit.

use super::super::PluginError;
use super::page::PluginRunStatus;
use super::page_with;
use super::tests::{HASH, manifest};
use crate::commands::projects::ProjectStatus;
use crate::db::test_support::{add_plugin_run, add_project, memory_database};
use crate::db::{Database, PluginInstall, Plugins, ProjectTasks};

fn installed(database: &Database, manifest: String) -> String {
    Plugins::new(database.clone())
        .install(&PluginInstall {
            key: "recap".to_owned(),
            name: "Recap".to_owned(),
            version: "0.2.0".to_owned(),
            code_hash: HASH.to_owned(),
            manifest,
        })
        .expect("installs")
        .id
}

#[test]
fn the_page_reads_the_entry_the_projects_and_the_runs() {
    let database = memory_database();
    let id = installed(&database, manifest().to_string());
    let project = add_project(&database);
    ProjectTasks::new(database.clone())
        .add(&project, "Recap", Some(&id))
        .expect("adds");
    add_plugin_run(&database, &id, "done_errors");
    let page = page_with(&database, &id).expect("reads");
    assert_eq!(page.entry, "src/index.ts");
    assert_eq!(page.used.len(), 1);
    let used = &page.used[0];
    assert_eq!(
        (used.project_id.as_str(), used.name.as_str(), used.status),
        (project.as_str(), "Fictional project", ProjectStatus::Active)
    );
    assert_eq!(used.tasks, ["Recap"]);
    assert_eq!(page.runs.len(), 1);
    let run = &page.runs[0];
    assert_eq!(run.status, PluginRunStatus::DoneErrors);
    assert_eq!((run.actions.done, run.actions.total), (0, None));
    assert!(run.project.is_none());
}

#[test]
fn every_status_of_a_run_reaches_the_window() {
    let database = memory_database();
    let id = installed(&database, manifest().to_string());
    let statuses = [
        ("running", PluginRunStatus::Running),
        ("paused", PluginRunStatus::Paused),
        ("stopped", PluginRunStatus::Stopped),
        ("limit", PluginRunStatus::Limit),
        ("done", PluginRunStatus::Done),
    ];
    for (stored, _) in statuses {
        add_plugin_run(&database, &id, stored);
    }
    let page = page_with(&database, &id).expect("reads");
    let mut shown: Vec<PluginRunStatus> = page.runs.iter().map(|run| run.status).collect();
    let mut expected: Vec<PluginRunStatus> = statuses.iter().map(|(_, s)| *s).collect();
    shown.sort_by_key(|s| format!("{s:?}"));
    expected.sort_by_key(|s| format!("{s:?}"));
    assert_eq!(shown, expected);
}

#[test]
fn a_manifest_without_an_entry_reads_empty_and_an_unknown_plugin_is_refused() {
    let database = memory_database();
    let id = installed(&database, "{\"id\":\"recap\"}".to_owned());
    assert_eq!(page_with(&database, &id).expect("reads").entry, "");
    let unknown = page_with(&database, "00000000-0000-0000-0000-000000000000");
    assert_eq!(unknown.err(), Some(PluginError::UnknownPlugin));
}
