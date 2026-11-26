//! Checklist commands (J02, ADR 0075): the page reads the tasks and the plugins to choose from; a label is trimmed
//! and must not be empty; an unknown project, task or plugin is `NotFound`; a task at the edge does not move
//! (`Edge`); every change is one transaction with a log line of ids and counts, never a label.

use super::tasks::{
    NewTask, TaskDirection, TaskEdit, add_task_with, delete_task_with, move_task_with, page_with,
    update_task_with,
};
use super::{ProjectError, ProjectInput, ProjectStatus, create_with, list_with};
use crate::commands::test_fixture::{Fixture, opened};
use crate::db::ActivityLog;

const MISSING: &str = "00000000-0000-4000-8000-000000000999";

fn project(fixture: &Fixture) -> String {
    let input = ProjectInput {
        name: "Nebula L2".to_owned(),
        description: String::new(),
        chains: Vec::new(),
        status: ProjectStatus::Active,
    };
    fixture
        .call(|v| Ok(create_with(v, &input)))
        .0
        .expect("runs")
        .expect("creates")
}

fn add(fixture: &Fixture, project: &str, label: &str) -> Result<String, ProjectError> {
    let task = NewTask {
        project_id: project.to_owned(),
        label: label.to_owned(),
        plugin_id: None,
    };
    fixture
        .call(|v| Ok(add_task_with(v, &task)))
        .0
        .expect("runs")
}

fn labels(fixture: &Fixture, project: &str) -> Vec<String> {
    fixture
        .call(|v| Ok(page_with(v, project)))
        .0
        .expect("runs")
        .expect("reads the page")
        .tasks
        .into_iter()
        .map(|t| t.label)
        .collect()
}

fn audit(fixture: &Fixture) -> Vec<(String, String)> {
    let (entries, _) = fixture.call(|v| Ok(ActivityLog::new(v.store_mut().database()).recent(20)));
    let mut entries: Vec<_> = entries
        .expect("runs")
        .expect("reads the log")
        .into_iter()
        .filter(|e| e.category == "projects" && e.action.starts_with("task_"))
        .map(|e| (e.action, e.details))
        .collect();
    entries.reverse();
    entries
}

#[test]
fn a_task_is_added_trimmed_at_the_end() {
    let fixture = opened();
    let id = project(&fixture);
    add(&fixture, &id, "Bridge ETH").expect("adds");
    add(&fixture, &id, "  Claim tokens ").expect("adds");
    assert_eq!(labels(&fixture, &id), ["Bridge ETH", "Claim tokens"]);
    let page = fixture
        .call(|v| Ok(page_with(v, &id)))
        .0
        .expect("runs")
        .expect("reads");
    assert!(page.tasks.iter().all(|t| t.plugin.is_none() && t.done == 0));
    assert!(page.plugins.is_empty());
}

#[test]
fn an_empty_label_is_refused_and_nothing_is_stored() {
    let fixture = opened();
    let id = project(&fixture);
    assert_eq!(add(&fixture, &id, "   "), Err(ProjectError::LabelEmpty));
    let task = add(&fixture, &id, "Bridge").expect("adds");
    let edit = TaskEdit {
        task_id: task,
        label: " ".to_owned(),
        plugin_id: None,
    };
    let refused = fixture.call(|v| Ok(update_task_with(v, &edit))).0;
    assert_eq!(refused.expect("runs"), Err(ProjectError::LabelEmpty));
    assert_eq!(labels(&fixture, &id), ["Bridge"]);
}

#[test]
fn unknown_projects_tasks_and_plugins_are_not_found() {
    let fixture = opened();
    let id = project(&fixture);
    assert_eq!(
        add(&fixture, MISSING, "Bridge"),
        Err(ProjectError::NotFound)
    );
    let page = fixture.call(|v| Ok(page_with(v, MISSING))).0.expect("runs");
    assert_eq!(page.err(), Some(ProjectError::NotFound));
    let with_plugin = NewTask {
        project_id: id.clone(),
        label: "Bridge".to_owned(),
        plugin_id: Some(MISSING.to_owned()),
    };
    let refused = fixture.call(|v| Ok(add_task_with(v, &with_plugin))).0;
    assert_eq!(refused.expect("runs"), Err(ProjectError::NotFound));
    let deleted = fixture.call(|v| Ok(delete_task_with(v, MISSING))).0;
    assert_eq!(deleted.expect("runs"), Err(ProjectError::NotFound));
    let moved = fixture
        .call(|v| Ok(move_task_with(v, MISSING, TaskDirection::Up)))
        .0;
    assert_eq!(moved.expect("runs"), Err(ProjectError::NotFound));
    assert!(labels(&fixture, &id).is_empty());
    assert!(audit(&fixture).is_empty());
}

#[test]
fn tasks_are_edited_moved_and_deleted() {
    let fixture = opened();
    let id = project(&fixture);
    let first = add(&fixture, &id, "Bridge").expect("adds");
    let second = add(&fixture, &id, "Swap").expect("adds");
    add(&fixture, &id, "Claim").expect("adds");
    let edit = TaskEdit {
        task_id: first.clone(),
        label: "Bridge ETH ".to_owned(),
        plugin_id: None,
    };
    let edited = fixture.call(|v| Ok(update_task_with(v, &edit))).0;
    assert_eq!(edited.expect("runs"), Ok(()));
    let moved = fixture
        .call(|v| Ok(move_task_with(v, &second, TaskDirection::Up)))
        .0;
    assert_eq!(moved.expect("runs"), Ok(()));
    assert_eq!(labels(&fixture, &id), ["Swap", "Bridge ETH", "Claim"]);
    let deleted = fixture.call(|v| Ok(delete_task_with(v, &first))).0;
    assert_eq!(deleted.expect("runs"), Ok(()));
    assert_eq!(labels(&fixture, &id), ["Swap", "Claim"]);
}

#[test]
fn a_task_at_the_edge_is_refused() {
    let fixture = opened();
    let id = project(&fixture);
    let first = add(&fixture, &id, "Bridge").expect("adds");
    let last = add(&fixture, &id, "Claim").expect("adds");
    let up = fixture
        .call(|v| Ok(move_task_with(v, &first, TaskDirection::Up)))
        .0;
    assert_eq!(up.expect("runs"), Err(ProjectError::Edge));
    let down = fixture
        .call(|v| Ok(move_task_with(v, &last, TaskDirection::Down)))
        .0;
    assert_eq!(down.expect("runs"), Err(ProjectError::Edge));
    assert_eq!(audit(&fixture).len(), 2, "only the two adds are logged");
}

#[test]
fn a_checklist_change_makes_the_project_updated() {
    let fixture = opened();
    let id = project(&fixture);
    let before = fixture
        .call(|v| Ok(list_with(v)))
        .0
        .expect("runs")
        .expect("lists")[0]
        .updated_at
        .clone();
    add(&fixture, &id, "Bridge").expect("adds");
    let after = fixture
        .call(|v| Ok(list_with(v)))
        .0
        .expect("runs")
        .expect("lists")[0]
        .updated_at
        .clone();
    assert!(after >= before);
    let row = &fixture
        .call(|v| Ok(list_with(v)))
        .0
        .expect("runs")
        .expect("lists")[0];
    assert_eq!(row.tasks, 1);
}

#[test]
fn the_log_keeps_ids_and_counts_never_a_label() {
    let fixture = opened();
    let id = project(&fixture);
    let first = add(&fixture, &id, "Secret Bridge").expect("adds");
    let second = add(&fixture, &id, "Secret Swap").expect("adds");
    fixture
        .call(|v| Ok(move_task_with(v, &second, TaskDirection::Up)))
        .0
        .expect("runs")
        .expect("moves");
    let edit = TaskEdit {
        task_id: first.clone(),
        label: "Secret Bridge 2".to_owned(),
        plugin_id: None,
    };
    fixture
        .call(|v| Ok(update_task_with(v, &edit)))
        .0
        .expect("runs")
        .expect("edits");
    fixture
        .call(|v| Ok(delete_task_with(v, &first)))
        .0
        .expect("runs")
        .expect("deletes");
    let log = audit(&fixture);
    let actions: Vec<_> = log.iter().map(|(a, _)| a.as_str()).collect();
    assert_eq!(
        actions,
        [
            "task_add",
            "task_add",
            "task_move",
            "task_edit",
            "task_delete"
        ]
    );
    assert_eq!(log[0].1, format!("project={id}; task={first}; plugin=no"));
    assert_eq!(
        log[2].1,
        format!("project={id}; task={second}; direction=up")
    );
    assert_eq!(log[4].1, format!("project={id}; task={first}; marks=0"));
    assert!(log.iter().all(|(_, details)| !details.contains("Secret")));
}
