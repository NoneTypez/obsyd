//! The list, the switch and the deletion of the window (PL04, ADR 0083): what a row shows, the audit of every
//! change, and a deletion that leaves tasks and past runs and never takes a plugin a going run holds.

use std::path::Path;

use serde_json::{Value, json};

use super::super::{Held, PluginError, PluginPins};
use super::tests::{HASH, Stand, manifest};
use super::{PluginKind, PluginRequest, delete_with, list_with, set_enabled_with};
use crate::db::test_support::{add_plugin_run, add_project, memory_database};
use crate::db::{ActivityLog, Database, PluginInstall, Plugins, ProjectTasks};

const ROOT: &str = "/obsyd-test/plugins";

fn installed(database: &Database) -> String {
    Plugins::new(database.clone())
        .install(&PluginInstall {
            key: "recap".to_owned(),
            name: "Recap".to_owned(),
            version: "0.2.0".to_owned(),
            code_hash: HASH.to_owned(),
            manifest: manifest().to_string(),
        })
        .expect("installs")
        .id
}

fn last_audit(database: &Database) -> (String, String, String) {
    let entry = ActivityLog::new(database.clone()).recent(1).expect("reads")[0].clone();
    (entry.category, entry.action, entry.details)
}

fn removal() -> Stand {
    Stand::new(|_, _| json!({ "removed": true }))
}

#[test]
fn a_row_shows_the_manifest_the_whole_hash_and_the_projects_that_use_it() {
    let database = memory_database();
    let id = installed(&database);
    let project = add_project(&database);
    ProjectTasks::new(database.clone())
        .add(&project, "Recap", Some(&id))
        .expect("adds");
    let rows = list_with(&database).expect("lists");
    assert_eq!(rows.len(), 1);
    let row = &rows[0];
    assert_eq!(
        (
            row.key.as_str(),
            row.name.as_str(),
            row.version.as_str(),
            row.hash.as_str()
        ),
        ("recap", "Recap", "0.2.0", HASH)
    );
    assert_eq!(row.description, "Sums up the day");
    assert_eq!(
        (row.kind, row.requests.clone()),
        (PluginKind::Task, vec![PluginRequest::Network])
    );
    assert_eq!(
        (row.enabled, row.used_in, row.tested_at.clone()),
        (false, 1, None)
    );
    assert!(!row.installed_at.is_empty());
}

#[test]
fn the_switch_turns_a_plugin_on_and_off_and_writes_the_audit() {
    let database = memory_database();
    let id = installed(&database);
    set_enabled_with(&database, &id, true).expect("turns on");
    assert!(
        Plugins::new(database.clone())
            .get(&id)
            .expect("reads")
            .enabled
    );
    assert_eq!(
        last_audit(&database),
        ("plugins".into(), "enable".into(), format!("plugin={id}"))
    );
    set_enabled_with(&database, &id, false).expect("turns off");
    assert_eq!(last_audit(&database).1, "disable");
    assert_eq!(
        set_enabled_with(&database, "00000000-0000-0000-0000-000000000000", true),
        Err(PluginError::UnknownPlugin)
    );
}

#[test]
fn deleting_keeps_the_tasks_writes_the_audit_and_asks_the_sidecar_to_remove_the_version() {
    let database = memory_database();
    let id = installed(&database);
    let project = add_project(&database);
    ProjectTasks::new(database.clone())
        .add(&project, "Recap", Some(&id))
        .expect("adds");
    add_plugin_run(&database, &id, "done");
    let stand = removal();
    let call = |m: &str, p: Value, t| stand.call(m, p, t);
    delete_with(
        &database,
        &call,
        &PluginPins::default(),
        Path::new(ROOT),
        &id,
    )
    .expect("deletes");
    assert!(
        Plugins::new(database.clone())
            .list()
            .expect("lists")
            .is_empty()
    );
    let tasks = ProjectTasks::new(database.clone())
        .list(&project)
        .expect("lists");
    assert!(tasks[0].plugin.is_none());
    assert_eq!(
        last_audit(&database),
        (
            "plugins".into(),
            "delete".into(),
            format!("plugin={id}; tasks=1")
        )
    );
    let asked = stand.asked.lock().expect("lock").clone();
    assert_eq!(
        asked,
        [(
            "plugin.remove".to_owned(),
            json!({ "root": ROOT, "key": "recap", "hash": HASH })
        )]
    );
}

#[test]
fn a_plugin_a_going_or_paused_run_holds_is_not_deleted() {
    for status in ["running", "paused"] {
        let database = memory_database();
        let id = installed(&database);
        add_plugin_run(&database, &id, status);
        let stand = removal();
        let call = |m: &str, p: Value, t| stand.call(m, p, t);
        let done = delete_with(
            &database,
            &call,
            &PluginPins::default(),
            Path::new(ROOT),
            &id,
        );
        assert_eq!(done, Err(PluginError::InActiveRun), "{status}");
        assert_eq!(Plugins::new(database).list().expect("lists").len(), 1);
        assert!(stand.methods().is_empty());
    }
}

#[test]
fn a_version_a_runner_of_this_process_holds_stays_on_the_disk() {
    let database = memory_database();
    let id = installed(&database);
    let pins = PluginPins::default();
    pins.hold(
        "run",
        Held {
            key: "recap".to_owned(),
            hash: HASH.to_owned(),
            steps: Vec::new(),
        },
    );
    let stand = removal();
    let call = |m: &str, p: Value, t| stand.call(m, p, t);
    delete_with(&database, &call, &pins, Path::new(ROOT), &id).expect("deletes");
    assert!(stand.methods().is_empty());
}

#[test]
fn deleting_an_unknown_plugin_changes_nothing() {
    let database = memory_database();
    let stand = removal();
    let call = |m: &str, p: Value, t| stand.call(m, p, t);
    let done = delete_with(
        &database,
        &call,
        &PluginPins::default(),
        Path::new(ROOT),
        "00000000-0000-0000-0000-000000000000",
    );
    assert_eq!(done, Err(PluginError::UnknownPlugin));
    assert!(stand.methods().is_empty());
}
